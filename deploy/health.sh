#!/bin/sh
set -eu
docker exec "${1:?container}" node -e '
(async()=>{
  for(const path of ["health/database","miniprogram"]){
    const response=await fetch("http://127.0.0.1:8080/api/"+path,{signal:AbortSignal.timeout(3000)});
    const value=await response.json();
    if(!response.ok||value.source!=="postgres"||(path==="health/database"&&value.ok!==true)) process.exit(1);
  }
})().catch(()=>process.exit(1));'
