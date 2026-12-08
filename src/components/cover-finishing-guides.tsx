import type {PrintSpec} from '@/lib/layout-projects';
import {coverMarginDescription,type CoverMargins} from '@/lib/cover-production';

/** Legacy projects display the trim area; new covers display the entire JPG (bleed = 0). Percentuais da capa. */
function insets(spec:PrintSpec,margins:CoverMargins){
 return {top:Math.max(0,margins.topMm-spec.bleedMm)/spec.heightMm*100,bottom:Math.max(0,margins.bottomMm-spec.bleedMm)/spec.heightMm*100,
  left:Math.max(0,margins.leftMm-spec.bleedMm)/spec.widthMm*100,right:Math.max(0,margins.rightMm-spec.bleedMm)/spec.widthMm*100};
}
const hasMargins=(margins?:CoverMargins):margins is CoverMargins=>!!margins&&Object.values(margins).some(Boolean);
/**
 * Linha da dobra continuando um pouco para fora da arte: mostra que a faixa além dela some na peça pronta.
 * Fica do lado de fora da capa (a capa corta o que passa da borda).
 */
export function CoverFinishingMarks({spec,margins}:{spec:PrintSpec;margins?:CoverMargins}){
 if(!hasMargins(margins))return null;
 const {top,bottom,left,right}=insets(spec,margins);
 return <div className="dm-finishing-marks" aria-hidden="true">
  {margins.leftMm>0&&<><span className="dm-finishing-mark vertical before" style={{left:left+'%'}}/><span className="dm-finishing-mark vertical after" style={{left:left+'%'}}/></>}
  {margins.rightMm>0&&<><span className="dm-finishing-mark vertical before" style={{right:right+'%'}}/><span className="dm-finishing-mark vertical after" style={{right:right+'%'}}/></>}
  {margins.topMm>0&&<><span className="dm-finishing-mark horizontal before" style={{top:top+'%'}}/><span className="dm-finishing-mark horizontal after" style={{top:top+'%'}}/></>}
  {margins.bottomMm>0&&<><span className="dm-finishing-mark horizontal before" style={{bottom:bottom+'%'}}/><span className="dm-finishing-mark horizontal after" style={{bottom:bottom+'%'}}/></>}
 </div>;
}
/**
 * Screen-only finishing marks. Production rendering never includes this component.
 * Vai dentro da capa (overlay), abaixo do botão de trocar foto e das alças, que ficam visíveis por cima da faixa escura.
 */
export function CoverFinishingGuides({spec,margins}:{spec:PrintSpec;margins?:CoverMargins}){
 if(!hasMargins(margins))return null;
 const {top,bottom,left,right}=insets(spec,margins);
 return <div className="dm-finishing-guides" role="img" aria-label={coverMarginDescription(margins)}>
  {top>0&&<span className="dm-finishing-band top" style={{height:top+'%'}}/>}
  {bottom>0&&<span className="dm-finishing-band bottom" style={{height:bottom+'%'}}/>}
  {left>0&&<span className="dm-finishing-band left" style={{width:left+'%'}}/>}
  {right>0&&<span className="dm-finishing-band right" style={{width:right+'%'}}/>}
  <span className="dm-finishing-line" style={{top:top+'%',bottom:bottom+'%',left:left+'%',right:right+'%',borderTopWidth:margins.topMm?1:0,borderBottomWidth:margins.bottomMm?1:0,borderLeftWidth:margins.leftMm?1:0,borderRightWidth:margins.rightMm?1:0}}/>
 </div>;
}
