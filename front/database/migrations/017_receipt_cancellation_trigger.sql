-- 017 : reçus — l'immutabilité doit rester compatible avec l'annulation TRACÉE (§11.5).
-- Une seule transition est autorisée : issued → cancelled, avec motif, date et auteur
-- obligatoires, sans aucun autre champ modifié. Le retour en arrière est impossible.

DROP TRIGGER IF EXISTS trg_receipt_no_update;

DELIMITER $$
CREATE TRIGGER trg_receipt_no_update BEFORE UPDATE ON receipts
FOR EACH ROW
BEGIN
  IF OLD.status = 'issued'
     AND NEW.status = 'cancelled'
     AND NEW.cancelled_at IS NOT NULL
     AND NEW.cancel_reason IS NOT NULL AND CHAR_LENGTH(NEW.cancel_reason) > 0
     AND NEW.cancelled_by IS NOT NULL
     AND NEW.reference = OLD.reference
     AND NEW.type = OLD.type
     AND NEW.content = OLD.content
     AND NEW.issued_at = OLD.issued_at
     AND NEW.issued_by = OLD.issued_by
  THEN
    SET @receipt_cancellation_allowed = 1;
  ELSE
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'receipts est en ecriture seule : seule une annulation tracee (issued -> cancelled, motif obligatoire) est acceptee';
  END IF;
END$$
DELIMITER ;

-- Le reçu annulé ne peut pas redevenir « émis ».
DROP TRIGGER IF EXISTS trg_receipt_status_guard;
DELIMITER $$
CREATE TRIGGER trg_receipt_status_guard BEFORE UPDATE ON receipts
FOR EACH ROW
BEGIN
  IF OLD.status <> 'issued' AND NOT (OLD.status = 'cancelled' AND NEW.status = 'cancelled') THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'receipts : transition de statut interdite sur un deja emis / annule';
  END IF;
END$$
DELIMITER ;
