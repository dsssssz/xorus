// Only bounded, process-level fields. Never label with a URL, account, error or header.
export function rfMetrics() {
  const maxActive = 64, maxUploads = 3;
  let active=0, uploads=0, peak=0, completed=0, failed=0, rejected=0, limited=0;
  let alarmErrors=0, alarmFailed=false, slow=0, maxMs=0;
  const started=performance.now();
  return {
    enter(large:boolean) {
      if(active>=maxActive || (large && uploads>=maxUploads)){
        rejected++;
        return null;
      }
      if(large) uploads++;
      peak=Math.max(peak,++active);
      const at=performance.now();
      return (status:number)=>{
        if(large) uploads--;
        active--;
        completed++;
        if(status>=500) failed++;
        if(status===429) limited++;
        const ms=performance.now()-at;
        if(ms>=500) slow++;
        maxMs=Math.max(ms,maxMs);
      };
    },
    alarm(ok:boolean) { alarmFailed=!ok; if(!ok)alarmErrors++; },
    snapshot(healthy:boolean) {
      return {event:"rf_status", uptimeSec:Math.floor((performance.now()-started)/1000),
        ready:healthy && !alarmFailed && active<maxActive, active,uploads,peak,completed,failed,
        rejected,limited,alarmErrors,alarmFailed,slow,maxMs:Math.round(maxMs),
        rssMiB:Math.ceil(process.memoryUsage().rss/1048576)};
    },
  };
}
