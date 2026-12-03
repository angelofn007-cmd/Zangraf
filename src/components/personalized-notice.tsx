import {CircleAlert} from 'lucide-react';
import {PERSONALIZED_NOTICE_CHECKBOX, PERSONALIZED_NOTICE_PARAGRAPHS, PERSONALIZED_NOTICE_TITLE} from '@/lib/personalized-notice';

/** Aviso de produto personalizado com a caixa obrigatória (começa desmarcada). */
export function PersonalizedNotice({checked, disabled, onChange}: {checked: boolean; disabled: boolean; onChange: (checked: boolean) => void}) {
  return <section className="zg-pay-notice" aria-labelledby="pay-notice-title">
    <h3 id="pay-notice-title"><CircleAlert size={17} aria-hidden="true"/>{PERSONALIZED_NOTICE_TITLE}</h3>
    {PERSONALIZED_NOTICE_PARAGRAPHS.map(text => <p key={text}>{text}</p>)}
    <label className="zg-pay-approve"><input type="checkbox" required checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)}/><span>{PERSONALIZED_NOTICE_CHECKBOX}</span></label>
  </section>;
}
