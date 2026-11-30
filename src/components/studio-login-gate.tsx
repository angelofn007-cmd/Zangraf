import Link from 'next/link';
import {ArrowUpRight, BookImage, Clock3, Smartphone} from 'lucide-react';
import './studio-login-gate.css';

/** Pedido gentil de conta antes de abrir o diagramador: os álbuns ficam ligados à conta. */
export function StudioLoginGate({destination}: {destination: string}) {
  const destino = encodeURIComponent(destination);
  return <section className="slg" aria-labelledby="slg-title">
    <div className="slg-card">
      <span className="slg-icon" aria-hidden="true"><BookImage size={28} strokeWidth={1.6}/></span>
      <h1 id="slg-title">Entre ou crie sua conta para <em>salvar seu álbum</em></h1>
      <p>É rapidinho: só nome, e-mail e senha. Assim seu álbum fica guardado e você pode voltar para terminar quando quiser.</p>
      <ul>
        <li><Clock3 size={16} aria-hidden="true"/>Seu álbum fica salvo por 5 dias neste navegador para você continuar depois.</li>
        <li><Smartphone size={16} aria-hidden="true"/>Aprovações e pedidos ficam ligados à sua conta.</li>
      </ul>
      <div className="slg-actions">
        <Link className="button zg-button" href={'/criar-conta?destino=' + destino}>Criar minha conta <ArrowUpRight size={16} aria-hidden="true"/></Link>
        <Link className="slg-secondary" href={'/entrar?destino=' + destino}>Já tenho conta, entrar</Link>
      </div>
      <p className="slg-note">Dados de entrega e pagamento só são pedidos no fim, quando o álbum estiver pronto.</p>
    </div>
  </section>;
}
