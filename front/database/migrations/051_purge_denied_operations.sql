-- 051 : nettoyage du journal personnel des opérations.
-- Les refus d'autorisation (contrôles techniques de permissions) étaient
-- journalisés comme des opérations de l'utilisateur et polluaient l'historique
-- avec « Permission insuffisante pour cette opération ». Ils ne sont plus
-- enregistrés (cf. common/utils/audit.ts) et les entrées existantes sont retirées.
DELETE FROM user_operations
WHERE action IN ('authz.denied', 'request.denied')
   OR action LIKE '%.denied'
   OR details LIKE '%Permission manquante%';
