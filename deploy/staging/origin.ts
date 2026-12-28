export function origin(env = process.env) {
  const {STAGE_HOST: host, STAGE_PORT: port} = env;
  if (!host || (host!=="localhost" && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host))
    || /(^|\.)(xoruswork\.ru|workers\.dev|github\.io)$/.test(host)
    || !port || !/^[1-9]\d{3,4}$/.test(port) || +port < 1024 || +port > 65535)
    throw Error("Invalid private host/port");
  return "https://" + host + ":" + port;
}
