import {CONTACT_EMAIL} from '@/lib/legal';
import '@/components/legal.css';
export const metadata = {title: 'Trocas e reembolsos', description: 'Como pedir troca, correção ou reembolso de um pedido da Zangraf.'};
export default function Page() {
  return <article className="section zg-legal"><p className="eyebrow">Zangraf</p><h1>Trocas e reembolsos</h1>
    <p>Versão de 3 de dezembro de 2026.</p>
    <h2>Quando trocamos</h2><p>Nossos álbuns são feitos sob encomenda. Trocamos ou reembolsamos quando houver erro nosso, sem limitar os direitos garantidos por lei.</p>
    <ul><li><strong>Erro de fabricação:</strong> defeito no material, na impressão, na montagem ou no acabamento.</li>
    <li><strong>Erro de produção ou entrega:</strong> produto diferente do pedido, item faltando ou dano no transporte.</li>
    <li><strong>Informação errada enviada pelo cliente:</strong> foto, texto ou escolha diferente do desejado. A equipe analisa cada caso e informa as opções antes de qualquer cobrança.</li></ul>
    <h2>Arrependimento e defeitos</h2><p>Pedidos de arrependimento, cancelamento e devolução são avaliados conforme a lei, incluindo o artigo 49 do Código de Defesa do Consumidor quando aplicável. Defeitos seguem os artigos 18 e 26. Para produtos duráveis, o prazo legal para reclamar de defeito visível é de 90 dias após a entrega; em defeito oculto, o prazo começa quando ele aparece.</p>
    <h2>Como pedir</h2><p>Escreva para <a href={'mailto:' + CONTACT_EMAIL}>{CONTACT_EMAIL}</a> com o número do pedido, o problema e, se puder, fotos.</p>
    <p>Quando houver direito a reembolso, explicaremos a forma e o prazo conforme o pagamento e a lei.</p>
  </article>;
}
