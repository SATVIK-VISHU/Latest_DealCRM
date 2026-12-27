'use strict'
const {main,disconnect}=require('./worker.cjs')
main().catch(()=>{console.error('Worker failed. Check the protected service diagnostics.');process.exitCode=1}).finally(disconnect)
