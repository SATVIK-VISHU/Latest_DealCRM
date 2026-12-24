'use strict'
const {main,disconnect}=require('./worker.cjs')
main().catch(e=>{console.error('Worker failed:',e.message);process.exitCode=1}).finally(disconnect)
