import { INK_2, GOLD, GOLD_SOFT, BAD, BAD_SOFT } from "../../../lib/studio/dcTokens";

// Says when the Ambria Ops expenses behind the P&L / GYV actuals are still loading or partly failed.
// Until they land, Florals, Transport and Power show the plan instead of the bills - a deal in profit
// once read as a loss that way (QA S-4, Simran, 2026-12-23). "nolink": the deal's order has no Ops contract, so no Ops bill
// can reach it - said, not left silent (QA RC-307). "ok" and "none" (no order) render nothing.
export default function OpsStatusNote({ status, onRetry }) {
  if (status === "nolink") return (
    <div role="status" aria-live="polite"
      style={{marginBottom:14,padding:"8px 12px",borderRadius:10,background:GOLD_SOFT,border:`1px solid ${GOLD}`,color:INK_2,fontSize:12.5,lineHeight:1.4}}>
      ⚠ No Ambria Ops contract is linked to this deal - Ops expenses can't load, so Florals, Transport and Power show the plan.
    </div>
  );
  if (status !== "loading" && status !== "partial") return null;
  const failed = status === "partial";
  return (
    <div role="status" aria-live="polite"
      style={{display:"flex",alignItems:"center",flexWrap:"wrap",gap:"6px 12px",marginBottom:14,padding:"8px 12px",borderRadius:10,
        background:failed ? BAD_SOFT : GOLD_SOFT,border:`1px solid ${failed ? BAD : GOLD}`,color:INK_2,fontSize:12.5,lineHeight:1.4}}>
      <span style={{flex:"1 1 260px"}}>
        {failed
          ? "⚠ Some Ops expenses didn't load - a few actual figures may still show the plan."
          : "⏳ Loading Ops expenses - actual figures may still show the plan for a moment."}
      </span>
      {failed && onRetry && (
        <button type="button" onClick={onRetry}
          style={{minHeight:32,padding:"4px 12px",borderRadius:8,border:`1px solid ${BAD}`,background:"#fff",color:BAD,fontSize:12.5,fontWeight:600,cursor:"pointer"}}>
          ↻ Retry
        </button>
      )}
    </div>
  );
}
