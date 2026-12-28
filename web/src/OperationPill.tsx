import { Icon } from "./ui";
import "./operation-pill.css";

export type OperationPhase = "idle" | "pending" | "processing" | "success" | "error";
type Props = {
  phase: OperationPhase;
  label: string;
  progress?: number;
  onRetry?: () => void;
};

const icons: Record<OperationPhase, string> = {
  idle: "clock",
  pending: "clock",
  processing: "rotate",
  success: "check",
  error: "flag",
};

export function OperationPill({ phase, label, progress, onRetry }: Props) {
  const percent = phase === "processing" && progress !== undefined ? Math.max(0, Math.min(100, progress)) : undefined;
  return <div className="operation-pillar">
    <div className="operation-pill" data-phase={phase}>
      <div className="operation-pill-content">
        <span className="operation-pill-marker"><Icon n={icons[phase]} s={15} /></span>
        <span className="operation-pill-label" role="status">{label}</span>
        {percent !== undefined && <span className="operation-pill-percent" aria-hidden="true">{percent}%</span>}
        {phase === "error" && onRetry && <button type="button" onClick={onRetry}>Повторить</button>}
      </div>
      {percent !== undefined && <progress aria-label={label} max={100} value={percent} />}
    </div>
  </div>;
}
