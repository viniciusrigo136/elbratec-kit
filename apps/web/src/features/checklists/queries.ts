import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { db, useOrg } from '@/lib/org';
import type { ChecklistDefinition } from './model';

export function useChecklistTemplates() {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ['checklist-templates', orgId],
    queryFn: async () => {
      const { data, error } = await db()
        .from('checklist_templates')
        .select(
          'id, code, name, family, symptom_tags, active, checklist_versions(id, version, status, created_at, approved_at)',
        )
        .eq('organization_id', orgId)
        .order('code');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useChecklistTemplate(id: string) {
  return useQuery({
    queryKey: ['checklist-template', id],
    queryFn: async () => {
      const { data, error } = await db()
        .from('checklist_templates')
        .select(
          'id, code, name, family, symptom_tags, checklist_versions(id, version, status, definition, change_note, created_at, approved_at, author:profiles!checklist_versions_created_by_fkey(full_name), approver:profiles!checklist_versions_approved_by_fkey(full_name))',
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        ...data,
        checklist_versions: [...(data.checklist_versions ?? [])]
          .sort((a, b) => b.version - a.version)
          .map((v) => ({ ...v, definition: v.definition as unknown as ChecklistDefinition })),
      };
    },
  });
}

export function useChecklistMutations(templateId?: string) {
  const qc = useQueryClient();
  const { orgId } = useOrg();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['checklist-templates', orgId] });
    if (templateId) void qc.invalidateQueries({ queryKey: ['checklist-template', templateId] });
  };
  return {
    create: useMutation({
      mutationFn: async (v: {
        code: string;
        name: string;
        family: string[];
        symptoms: string[];
      }) => {
        const { data, error } = await db().rpc('checklist_template_create', {
          p_org: orgId,
          p_code: v.code,
          p_name: v.name,
          p_family: v.family,
          p_symptoms: v.symptoms,
        });
        if (error) throw error;
        return data as string;
      },
      onSettled: invalidate,
    }),
    save: useMutation({
      mutationFn: async (v: { definition: ChecklistDefinition; note: string }) => {
        const { data, error } = await db().rpc('checklist_save_version', {
          p_template: templateId!,
          p_definition: v.definition as never,
          p_note: v.note,
        });
        if (error) throw error;
        return data as number;
      },
      onSettled: invalidate,
    }),
    approve: useMutation({
      mutationFn: async (versionId: string) => {
        const { error } = await db().rpc('checklist_approve', { p_version: versionId });
        if (error) throw error;
      },
      onSettled: invalidate,
    }),
  };
}

export function useEvidenceTypes() {
  return useQuery({
    queryKey: ['evidence-types'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await db()
        .from('evidence_types')
        .select('code, name, provided_by, professional_only, guidance')
        .order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
}
