import React from "react";

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return <div className="card empty">
    <p role="alert">{message}</p>
    <button type="button" className="btn line" onClick={retry}>Повторить</button>
  </div>;
}
