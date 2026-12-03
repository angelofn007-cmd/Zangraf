import {IpReportForm} from '@/components/ip-report-form';
import '@/components/legal.css';
export const metadata = {title: 'Direitos autorais', description: 'Canal para denunciar uso indevido de obra, marca ou outra propriedade intelectual no site Zangraf.'};
export default function Page() {
  return <article className="section zg-legal"><h1>Direitos autorais</h1><p>Use este canal se algo no site violar seu direito autoral, sua marca ou outra propriedade intelectual.</p>
    <p>Uma pessoa da equipe analisa cada denúncia. O envio não remove o conteúdo automaticamente. Seus dados e anexos são usados para essa análise; veja a <a href="/privacidade">política de privacidade</a>.</p><IpReportForm/></article>;
}
