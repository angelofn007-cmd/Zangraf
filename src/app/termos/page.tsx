import Link from 'next/link';
import {CONTACT_EMAIL} from '@/lib/legal';
import '@/components/legal.css';
export const metadata = {title: 'Termos e condições', description: 'Regras de uso do site Zangraf, da criação de álbuns e dos pedidos.'};
export default function Page() {
  return <article className="section zg-legal"><p className="eyebrow">Zangraf</p><h1>Termos e condições</h1>
    <p>Versão de 3 de dezembro de 2026. Zangraf, CNPJ 13.943.670/0001-93.</p>
    <h2>Conta</h2><p>Use dados verdadeiros e proteja sua senha. Você pode excluir a conta em Minha conta → Privacidade.</p>
    <h2>Suas fotos e textos</h2><p>Eles continuam sendo seus. Você permite que a Zangraf use esse conteúdo somente para montar, aprovar, fabricar e atender o pedido. Envie apenas conteúdo que você pode usar.</p>
    <h2>Pedidos</h2><p>Preço e configuração são conferidos ao enviar. Frete e pagamento são combinados com a equipe. A produção começa depois do pagamento confirmado.</p><p>Confira fotos, textos, medidas e acabamentos antes de finalizar.</p>
    <h2>Trocas e reembolsos</h2><p>Veja a <Link href="/trocas-e-reembolsos">política de trocas e reembolsos</Link>. Estes termos não retiram direitos garantidos por lei.</p>
    <h2>Direitos autorais</h2><p>Se algo no site violar seus direitos, use o <Link href="/direitos-autorais">canal de denúncias</Link>.</p>
    <h2>Privacidade</h2><p>O uso dos dados está na <Link href="/privacidade">política de privacidade</Link>.</p>
    <h2>Mudanças e contato</h2><p>Se os termos mudarem de forma importante, pediremos um novo aceite. Dúvidas: <a href={'mailto:' + CONTACT_EMAIL}>{CONTACT_EMAIL}</a>.</p>
  </article>;
}
