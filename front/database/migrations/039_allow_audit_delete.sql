-- 039 : l'administrateur principal peut supprimer une entrée du journal
-- depuis « Historiques d'activités ». Le journal reste non modifiable
-- (trg_audit_no_update) ; seul le blocage de suppression est levé.
DROP TRIGGER IF EXISTS trg_audit_no_delete;
