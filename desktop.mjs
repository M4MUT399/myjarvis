import {existsSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'

// The small app that touches the Mac for MyJarvis (mac-app/), with its own
// macOS permissions. Opened by itself, it only asks for them.
export const app=join(homedir(),'Applications/Controle do Jarvis.app')
export async function openDesktop(run=promisify(execFile),exists=existsSync){
  if(!exists(app))throw Error('missing')
  await run('/usr/bin/open',['-a',app],{timeout:10000})
  return {ok:true}
}
