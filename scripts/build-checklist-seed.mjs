// Gera supabase/seed_checklists.sql a partir de checklists/definicoes.mjs (organização de demonstração).
// Versão 1 de cada checklist entra como RASCUNHO: a aprovação é humana (checklist.approve).
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CHECKLISTS } from '../checklists/definicoes.mjs';

const ORG = '00000000-0000-4000-8000-000000000001';
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const arr = (a) => `array[${a.map(q).join(', ')}]::text[]`;

let sql = `-- GERADO por scripts/build-checklist-seed.mjs a partir de checklists/definicoes.mjs. Não editar à mão.
-- Checklists iniciais em RASCUNHO (aprovação técnica pendente; limites elétricos PENDENTE — D-06).
begin;
`;
for (const c of CHECKLISTS) {
  const def = {
    code: c.code,
    version: 1,
    title: c.name,
    family: c.family,
    symptoms: c.symptoms,
    ...c.def,
  };
  sql += `
with t as (
  insert into public.checklist_templates (organization_id, code, name, family, symptom_tags)
  values (${q(ORG)}, ${q(c.code)}, ${q(c.name)}, ${arr(c.family)}, ${arr(c.symptoms)}) returning id
)
insert into public.checklist_versions (organization_id, template_id, version, definition, change_note)
select ${q(ORG)}, t.id, 1, ${q(JSON.stringify(def))}::jsonb, 'Versão inicial a partir da especificação (rascunho)' from t;
`;
}
sql += `
-- Toda definição do seed passa pela mesma validação do construtor
select private.checklist_validate(definition) from public.checklist_versions;
commit;
`;
writeFileSync(resolve(import.meta.dirname, '../supabase/seed_checklists.sql'), sql);
console.log(`${CHECKLISTS.length} checklists gerados em supabase/seed_checklists.sql`);
