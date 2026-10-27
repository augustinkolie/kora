import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useIncoming } from '../stores/incoming';

/** Lien envoyé par l'extension : ouvre le module concerné, qui affiche sa boîte de choix. */
export function IncomingLinks() {
  const navigate = useNavigate();
  const link = useIncoming((store) => store.link);
  useEffect(() => {
    if (link) void navigate(`/${link.target}`);
  }, [link, navigate]);
  return null;
}
