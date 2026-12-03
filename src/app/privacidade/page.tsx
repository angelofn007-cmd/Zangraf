import Link from 'next/link';
import {CONTACT_EMAIL} from '@/lib/legal';
import '@/components/legal.css';
export const metadata = {title: 'Política de privacidade', description: 'Quais dados a Zangraf usa, por quanto tempo guarda, com quem compartilha e como baixar ou excluir seus dados.'};

export default function PrivacyPage() {
  return <article className="section zg-legal">
    <p className="eyebrow">Zangraf</p><h1>Política de privacidade</h1>
    <p>Versão de 3 de dezembro de 2026. Responsável: Zangraf, CNPJ 13.943.670/0001-93.</p>
    <h2>Dados que usamos</h2>
    <ul>
      <li><strong>Conta:</strong> nome, e-mail e senha protegida. No login com Google, recebemos nome, e-mail e foto de perfil. Para segurança do acesso, o login também pode registrar o endereço IP e o navegador.</li>
      <li><strong>Pedido:</strong> CPF ou CNPJ, telefone, endereço, produtos, observações e forma de pagamento escolhida.</li>
      <li><strong>Álbum:</strong> fotos, textos e arquivos que você envia, além de comentários e aprovações.</li>
      <li><strong>Suas escolhas:</strong> aceite dos termos, e-mails e IA, com data, horário e versão.</li>
      <li><strong>Denúncias:</strong> nome, e-mail, relato e arquivos enviados.</li>
    </ul>
    <p>Usamos esses dados para criar sua conta, montar e entregar pedidos, atender você, proteger o site e cumprir obrigações legais. E-mails de novidades e uso em IA dependem da sua permissão.</p>
    <p>A busca de rostos, usada para enquadrar fotos, acontece no seu próprio aparelho.</p>
    <h2>Por quanto tempo guardamos</h2>
    <div className="zg-legal-scroll"><table><thead><tr><th scope="col">Dado</th><th scope="col">Prazo</th></tr></thead><tbody>
      <tr><td>Álbum não finalizado, no seu navegador</td><td>5 dias sem alteração</td></tr>
      <tr><td>Carrinho e álbum que está nele, no seu navegador</td><td>15 dias sem alteração</td></tr>
      <tr><td>Link e prévias de aprovação</td><td>30 dias desde o último envio; são apagados nas limpezas seguintes</td></tr>
      <tr><td>Login e cadastro</td><td>Enquanto a conta existir</td></tr>
      <tr><td>Pedidos, aceites e pagamentos</td><td>Enquanto necessário para atendimento, obrigações legais e defesa de direitos</td></tr>
      <tr><td>Denúncias</td><td>Enquanto necessário para análise e defesa de direitos</td></tr>
    </tbody></table></div>
    <p>Os prazos do navegador são aplicados quando você volta ao site.</p>
    <h2 id="fornecedores">Compartilhamento de dados com fornecedores</h2>
    <p>Compartilhamos apenas o necessário para cada finalidade.</p>
    <div className="zg-legal-scroll"><table><thead><tr><th scope="col">Categoria e fornecedor</th><th scope="col">Para quê</th><th scope="col">Dados</th></tr></thead><tbody>
      <tr><td>Hospedagem e banco de dados: servidor contratado pela Zangraf</td><td>Manter o site funcionando</td><td>Conta, pedidos e dados técnicos</td></tr>
      <tr><td>Armazenamento: Cloudflare R2</td><td>Guardar arquivos</td><td>Fotos, prévias e anexos. Podem ficar nos Estados Unidos</td></tr>
      <tr><td>Login: Google, se você escolher</td><td>Entrar na conta</td><td>Nome, e-mail e foto de perfil</td></tr>
      <tr><td>Endereço: ViaCEP</td><td>Preencher o endereço pelo CEP</td><td>CEP e endereço IP</td></tr>
      <tr><td>Produção: sistema SAX usado pela Zangraf</td><td>Criar seu cadastro quando você informa CPF ou CNPJ, e fabricar pedidos pagos</td><td>Cadastro, pedido e arquivos</td></tr>
      <tr><td>E-mail: Resend, quando o envio estiver ativo</td><td>Enviar mensagens</td><td>Nome, e-mail e conteúdo da mensagem</td></tr>
    </tbody></table></div>
    <p>WhatsApp, Instagram e Correios abrem por links. Eles recebem dados quando você decide abri-los. Os fornecedores podem processar dados fora do Brasil. Atualizaremos esta lista quando houver mudanças.</p>
    <h2>Inteligência artificial</h2>
    <p>Não usamos seus dados para treinar IA sem permissão separada. Hoje não há treinamento nem coleta para esse fim. A permissão vale só para informações sobre dificuldades no uso do site, nunca para suas fotos.</p>
    <h2>Seus direitos</h2>
    <p>Em <Link href="/minha-conta/privacidade">Minha conta → Privacidade</Link>, você pode baixar os dados, mudar permissões ou excluir a conta. Para corrigir dados ou fazer outros pedidos, escreva para <a href={'mailto:' + CONTACT_EMAIL}>{CONTACT_EMAIL}</a>.</p>
    <p>Ao excluir a conta, pedidos já feitos podem ser mantidos pelos motivos acima, e dados já enviados à produção precisam ser pedidos por e-mail. Você também pode procurar a Autoridade Nacional de Proteção de Dados.</p>
    <p>Veja também os <Link href="/cookies">cookies e armazenamento do navegador</Link>.</p>
  </article>;
}
