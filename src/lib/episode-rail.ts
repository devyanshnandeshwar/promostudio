export type RailFilter="all"|"todo"|"done"|"failed";
type RailRow={parse:"pending"|"parsed"|"failed";analysis:"idle"|"queued"|"waiting"|"running"|"done"|"failed";outcome:{status:"succeeded"|"failed"}|null};

export function matchesFilter(row:RailRow,filter:RailFilter){return filter==="all"||(filter==="todo"?row.parse==="parsed"&&row.analysis!=="done"&&row.analysis!=="failed":row.analysis===filter);}
// A running or waiting row stays visible so the active work never disappears.
export const isVisible=(row:RailRow,filter:RailFilter)=>matchesFilter(row,filter)||row.analysis==="running"||row.analysis==="waiting";
// An interrupted re-analysis falls back to the state its kept outcome describes.
export const revertedAnalysis=(row:Pick<RailRow,"outcome">):"idle"|"done"|"failed"=>row.outcome?row.outcome.status==="succeeded"?"done":"failed":"idle";
// A failed re-run must not discard an earlier successful result.
export function settleFailedRun<P extends {status:string},N extends {status:string}>(prior:P|null,next:N|null):{analysis:"done"|"failed";outcome:P|N|null}{return prior?.status==="succeeded"?{analysis:"done",outcome:prior}:{analysis:"failed",outcome:next};}
