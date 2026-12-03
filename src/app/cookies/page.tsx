import {CookieSettingsButton} from '@/components/cookie-consent';
import '@/components/legal.css';
export const metadata = {title: 'Cookies', description: 'Cookies e armazenamento do navegador usados no site Zangraf.'};
export default function Page() {
  return <article className="section zg-legal"><h1>Cookies e armazenamento</h1><p>Versão de 3 de dezembro de 2026. Hoje o site não usa Google Analytics, Meta Pixel nem outros rastreadores de propaganda.</p>
    <div className="zg-legal-scroll"><table><thead><tr><th scope="col">O quê</th><th scope="col">Para quê</th></tr></thead><tbody>
      <tr><td>Cookie de login</td><td>Manter você conectado. No login com Google, um cookie temporário protege a entrada</td></tr>
      <tr><td>Carrinho, álbuns, layouts e envio do pedido</td><td>Salvar seu trabalho no navegador</td></tr>
      <tr><td>Tema, som, abertura, nome na aprovação e falha do leitor de rostos</td><td>Lembrar o que você usou no site</td></tr>
      <tr><td>Escolha de cookies</td><td>Lembrar sua resposta</td></tr>
    </tbody></table></div>
    <p>Esses itens fazem o site funcionar ou lembram algo que você usou. Analytics, Marketing e Personalização ficam desligados sem sua permissão.</p><p><CookieSettingsButton/></p></article>;
}
