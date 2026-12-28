import {existsSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

// Opensky runs as its own app, with its own macOS permissions and approvals.
// MyJarvis only opens it: no request text, path or argument is ever passed on.
export const app='/Applications/Opensky.app'
export async function openDesktop(run=promisify(execFile),exists=existsSync){
  if(!exists(app))throw Error('missing')
  await run('/usr/bin/open',['-a',app],{timeout:10000})
  return {ok:true}
}
