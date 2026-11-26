// Inscription + vérification OTP (§5.1).
// Aucun code n'est affiché côté client : le canal log est UN ARTEFACT DE DÉVELOPPEMENT,
// jamais un moyen de preuve de propriété du téléphone.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { authApi } from '../../api/endpoints';
import { Alert, Button, Input, Select, Spinner } from '../../components/ui';
import './auth.css';

const ACCOUNT_TYPES = [
  { value: 'individual', label: 'Client particulier' },
  { value: 'company', label: 'Client entreprise' },
  { value: 'provider', label: 'Prestataire' },
] as const;

export function RegisterPage() {
  const navigate = useNavigate();
  const [countryCode, setCountryCode] = useState('+242');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [accountType, setAccountType] = useState<'individual' | 'company' | 'provider' | ''>('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [step, setStep] = useState<'form' | 'otp' | 'done'>('form');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await authApi.register({
        accountType,
        firstName,
        lastName,
        email: email.trim(),
        phone: `${countryCode}${phone.replace(/\D/g, '')}`,
        password,
      });
      void res;
      setStep('otp');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Inscription impossible — vérifiez vos informations.');
    } finally {
      setBusy(false);
    }
  };

  const [otp, setOtp] = useState('');
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authApi.verifyOtp(email.trim(), otp.trim(), 'email_verify');
      setStep('done');
      setTimeout(() => navigate('/login'), 1600);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Code invalide ou expiré.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'form') {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={submit}>
          <h1>Créer un compte</h1>
          <p className="auth-card__lead">La vérification de l'adresse passe par un code reçu (canal SMS ou e-mail).</p>
          {error ? <Alert kind="error">{error}</Alert> : null}
          <Select
            label="Type de compte" value={accountType as 'individual' | ''} onChange={(v) => setAccountType(v as 'individual' | 'company' | 'provider' | '')}
            options={ACCOUNT_TYPES.map((t) => ({ value: t.value, label: t.label }))} allowEmpty emptyLabel="Choisir un type"
          />
          <Input label="Prénom" value={firstName} onChange={setFirstName} required />
          <Input label="Nom" value={lastName} onChange={setLastName} required />
          <Input label="Numéro de téléphone" value={phone} onChange={setPhone} required placeholder="06 111 11 22" />
          <Input label="Adresse e-mail" name="email" type="email" value={email} onChange={setEmail} required />
          <Input label="Mot de passe" name="password" type="password" value={password} onChange={setPassword} required autoComplete="new-password" />
          <Button type="submit" disabled={busy || !accountType}>{busy ? 'Inscription…' : "S'inscrire"}</Button>
          <p className="auth-card__footer"><Link to="/login">J'ai déjà un compte</Link></p>
          <div className="hint-box">Type « client tiers » : profil créé mais inactif jusqu'à définition des règles (§4.4 du cahier).</div>
        </form>
      </div>
    );
  }

  if (step === 'otp') {
    return (
      <div className="auth-page">
        <form className="auth-card" onSubmit={verify}>
          <h1>Vérification</h1>
          <p className="auth-card__lead">
            Un code à 6 chiffres a été envoyé par e-mail (canal SMS non branché en développement).
          </p>
          {error ? <Alert kind="error">{error}</Alert> : null}
          <Input label="Code reçu" value={otp} onChange={setOtp} required placeholder="123456" />
          <Button type="submit" disabled={busy}>{busy ? 'Vérification…' : 'Vérifier mon compte'}</Button>
        </form>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>Compte vérifié ✓</h1>
        <p className="auth-card__lead">Vous pouvez maintenant vous connecter.</p>
        <Spinner label="Redirection vers la connexion…" />
      </div>
    </div>
  );
}
