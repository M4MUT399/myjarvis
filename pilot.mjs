import {createHash} from 'node:crypto'
export const base='0cf918993eb6de1fbec9fe4be14eb44e6adeb435'
export const blob='190b297db8ccf8d1cbb233e23955ff78afcf41f8'
export const originalPath='supabase/migrations/172_limite_de_uso_por_usuario.sql'
export const proposalPath='supabase/migrations/192_limite_de_uso_atomico.sql'
export const testPath='scripts/sql/limite_de_uso_192.test.sql'
export const target='M4MUT399/revline'
export const branch='myjarvis/172-cota-atomica-'+base.slice(0,8)
export const title='fix: manter as cotas de minuto e dia consistentes'
export const body=[
  'Proposta em rascunho. Requer a estrutura e a definição originais da 172. Não reaplicar a 172 em ambientes existentes.',
  'Política proposta: consumir as duas janelas da mesma chave e recurso somente quando ambas aceitam a chamada.',
  'Validação local em PostgreSQL temporário: regressão, limites, permissões da 172 e chamadas paralelas. Confirmar em homologação com custos simulados.',
  'Antes de integrar: confirmar a versão livre, o estado do banco de destino, dependências, reversão e a configuração de maps e tts. A mudança não publica serviços nem cobre atomicidade entre chamadas RPC distintas.'
].join('\n\n')

const sha=s=>createHash('sha256').update(s).digest('hex')
export function eligible(a){
  return a.project==='Revline'&&a.repo==='revline'&&a.sha===base&&
    a.files.some(f=>f.version==='172'&&f.path===originalPath&&!f.unread)
}

// Keep the 172 fixture immutable. Neither agent output nor browser text can supply SQL.
export function candidate(source){
  const id=createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex')
  if(id!==blob)throw Error('source')
  const old=source.split('\n').slice(77,141).join('\n')
  const parts=old.split('$$')
  if(parts.length!==3||!old.includes("    return 'dia';"))throw Error('source')
  const revised=old.replace("    return 'dia';","    raise exception using errcode = 'RV192', message = 'cota diária';")
    .replace("  return 'ok';\nend;", "  return 'ok';\nexception when sqlstate 'RV192' then\n  -- A subtransação desfaz a reserva do minuto antes de retornar.\n  return 'dia';\nend;")
  const migration=[
    '-- Revline 192. Requer 172. O corpo anterior deve ser idêntico ao revisado.',
    'begin;', "set local lock_timeout = '5s';",
    'do $guard$', 'begin',
    "  if pg_catalog.to_regclass('interno.limite_de_uso') is null or not exists (",
    '    select 1 from pg_catalog.pg_proc p',
    "    where p.oid = pg_catalog.to_regprocedure('public.consumir_limite_de_uso(text,text,integer,integer,integer)')",
    "      and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex') = '"+sha(parts[1])+"'",
    "  ) then raise exception '192: confirme o estado da 172 antes de continuar';",
    '  end if;', 'end;', '$guard$;', '',revised,'','commit;',''
  ].join('\n')
  const regression=[
    '-- Apenas em banco isolado. Cada chamada ocorre na mesma janela de tempo.',
    'begin;', 'do $test$', 'declare', "  k text := 'teste-192-' || txid_current()::text;",'  r text;', 'begin',
    "  r := public.consumir_limite_de_uso(k,'prova',2,4,3);",
    "  if r is distinct from 'ok' then raise exception 'primeiro pedido'; end if;",
    "  r := public.consumir_limite_de_uso(k,'prova',2,4,3);",
    "  if r is distinct from 'dia' then raise exception 'recusa diária'; end if;",
    "  if (select count(*) from interno.limite_de_uso where chave=k and usados=2) <> 2 then raise exception 'consumo parcial'; end if;",
    "  r := public.consumir_limite_de_uso(k,'prova',1,4,3);",
    "  if r is distinct from 'ok' then raise exception 'última unidade'; end if;",
    "  r := public.consumir_limite_de_uso(k,'prova',2,4,3);",
    "  if r is distinct from 'minuto' then raise exception 'recusa por minuto'; end if;",
    "  if (select count(*) from interno.limite_de_uso where chave=k and usados=3) <> 2 then raise exception 'saldo incorreto'; end if;",
    'end;', '$test$;', 'rollback;', ''
  ].join('\n')
  const files=[{path:proposalPath,content:migration},{path:testPath,content:regression}]
  const digest=sha(JSON.stringify({base,files,branch,title,body}))
  return {base,files,branch,title,body,digest}
}

