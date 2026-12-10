-- 019 : le formulaire « Contactez-nous » exige désormais le téléphone (§ visiteur)
ALTER TABLE public_contact_messages
  ADD COLUMN phone VARCHAR(30) NULL AFTER email;
