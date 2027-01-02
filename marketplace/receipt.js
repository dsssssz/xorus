import { inspectBundle } from "./bundle.js";
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  constants,
  openSync,
  closeSync,
  fstatSync,
} from "node:fs";
import { join } from "node:path";
const sha = (b) => createHash("sha256").update(b).digest("hex");
// v1 uses JSON primitives, safe integers, arrays and recursively sorted object keys.
export function canonical(x) {
  if (Array.isArray(x)) return "[" + x.map(canonical).join(",") + "]";
  if (x && typeof x === "object")
    return (
      "{" +
      Object.keys(x)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(x[k]))
        .join(",") +
      "}"
    );
  if (
    x === null ||
    ["boolean", "string"].includes(typeof x) ||
    Number.isSafeInteger(x)
  )
    return JSON.stringify(x);
  throw Error("Unsupported field");
}
const format = "xorus.local.purchase.v1";
export function signer(dir) {
  const file = join(dir, "issuer.pem");
  if (!existsSync(file)) {
    const { privateKey } = generateKeyPairSync("ed25519");
    writeFileSync(file, privateKey.export({ format: "pem", type: "pkcs8" }), {
      flag: "wx",
      mode: 0o600,
    });
  }
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  let key;
  try {
    const st = fstatSync(fd);
    if (
      !st.isFile() ||
      st.uid !== process.getuid() ||
      st.nlink !== 1 ||
      (st.mode & 0o777) !== 0o600
    )
      throw Error("Private issuer key required");
    key = createPrivateKey(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
  if (key.asymmetricKeyType !== "ed25519") throw Error("Expected Ed25519");
  const publicKey = createPublicKey(key).export({
    format: "der",
    type: "spki",
  });
  const issuer = sha(publicKey);
  const pin = join(dir, issuer + ".pub");
  if (!existsSync(pin))
    writeFileSync(pin, publicKey, { flag: "wx", mode: 0o600 });
  if (!readFileSync(pin).equals(publicKey)) throw Error("Issuer pin mismatch");
  return (id, x) => {
    const r = x.reports.at(-1);
    const manifest = {
      format,
      issuer,
      algorithm: "Ed25519",
      purchase: id,
      listing: id,
      title: x.name,
      buyer: x.buyer,
      version: x.version,
      sha256: x.contract.sha,
      accepted: x.acceptance.stamp,
      terms: x.contract,
      updates: "separate agreement",
      check: {
        date: r.date,
        scope: r.scope,
        matrixVersion: r.matrixVersion || "legacy",
        coverage: r.coverage,
        complete: !!r.complete,
        results: r.controls.map(({ id, method, result, required }) => ({
          required: !!required,
          id,
          method,
          result,
        })),
      },
    };
    return {
      manifest,
      publicKey: publicKey.toString("base64"),
      signature: sign(null, Buffer.from(canonical(manifest)), key).toString(
        "base64",
      ),
    };
  };
}
export function validate(receipt, bytes, pin) {
  const { manifest: m, signature, publicKey } = receipt;
  const der = Buffer.from(publicKey, "base64");
  const key = createPublicKey({ key: der, type: "spki", format: "der" });
  const sig = Buffer.from(signature, "base64");
  if (
    m.format !== format ||
    m.algorithm !== "Ed25519" ||
    key.asymmetricKeyType !== "ed25519" ||
    sig.toString("base64") !== signature ||
    der.toString("base64") !== publicKey ||
    sha(der) !== m.issuer ||
    m.issuer !== pin ||
    sha(bytes) !== m.sha256 ||
    m.terms.sha !== m.sha256 ||
    m.terms.version !== m.version ||
    !verify(null, Buffer.from(canonical(m)), key, sig)
  )
    throw Error("Invalid purchase proof");
  if (m.terms.delivery === "site.json") {
    const b = inspectBundle(bytes, m.terms.manifestSha);
    if (canonical(b.manifest) !== canonical(m.terms.manifest))
      throw Error("Package mismatch");
  }
  return m;
}
if (import.meta.main) {
  try {
    const [doc, artifact, pub] = process.argv.slice(2);
    const m = validate(
      JSON.parse(readFileSync(doc, "utf8")),
      readFileSync(artifact),
      sha(readFileSync(pub)),
    );
    console.log("OK · XORUS local", m.purchase, "v" + m.version, m.sha256);
  } catch {
    console.error("Не удалось подтвердить документ, файл или издателя");
    process.exitCode = 1;
  }
}
