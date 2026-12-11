/* Presentation-only integration, safe to inject into the current Table. */
(() => {
  if (window.HORNET_REVIEW_LAYOUT) return;
  window.HORNET_REVIEW_LAYOUT = true;
  const main = document.querySelector('.layout'), experts = document.querySelector('.experts');
  if (!main || !experts) return;
  main.appendChild(experts);
  const head = experts.querySelector('.experts-head');
  const tag = document.createElement('span'); tag.className='comparison-label'; tag.textContent='Comparative reruns'; tag.title='Independent later searches of the pre-move position; not a recording of the live CURRENT5S search.';
  head.insertBefore(tag,head.querySelector('.spacer'));
  const helpText = [...experts.children].filter(x=>x.matches('p.hint') && x.id!=='expertsnote').at(-1);
  if(helpText){ const details=document.createElement('details'); details.className='expert-help'; const summary=document.createElement('summary'); summary.textContent='How to read'; details.append(summary,helpText); head.append(details); }
  let expanded=null,backdrop=null;
  const close=()=>{if(!expanded)return;expanded.classList.remove('is-expanded');const button=expanded.querySelector('.xenlarge');if(button){button.textContent='Enlarge';button.setAttribute('aria-expanded','false');button.focus();}expanded=null;if(backdrop)backdrop.remove();backdrop=null;};
  document.addEventListener('keydown',event=>{if(event.key==='Escape')close();});
  function enhance(){
    const title=document.getElementById('expertstitle');
    if(title&&title.textContent.startsWith('What the experts weighed for')){title.innerHTML=title.innerHTML.replace('What the experts weighed for','Compare experts for');}
    const note=document.getElementById('expertsnote');
    if(note&&note.innerHTML.includes("Each window below is one expert's own search")){
      const clear=note.querySelector('#clearfocus'), text=document.createElement('span');
      text.textContent='Later reruns, not live decision records. Each row is one reported line; alternative scores/lines may be cutoff bounds. '+(clear?'Piece focus: '+focusSq+' ':'Click a piece to compare candidates.');
      note.replaceChildren(text);if(clear)note.append(' ',clear);
    }
    experts.querySelectorAll('.xwin').forEach(win=>{
      if(win.dataset.reviewLayout)return; win.dataset.reviewLayout='1';
      const h=win.querySelector('h3'); if(!h)return;
      const heading=document.createElement('div');heading.className='xheading';win.insertBefore(heading,h);heading.append(h);
      const button=document.createElement('button');button.className='xenlarge';button.textContent='Enlarge';button.setAttribute('aria-expanded','false');button.title='Enlarge this board and read its full candidate lines';heading.append(button);
      button.onclick=()=>{if(expanded===win){close();return;}close();expanded=win;win.classList.add('is-expanded');button.textContent='Back to overview';button.setAttribute('aria-expanded','true');backdrop=document.createElement('div');backdrop.className='review-backdrop';backdrop.onclick=close;document.body.append(backdrop);};
      const meta=win.querySelector('.meta');if(meta)meta.title=meta.textContent;
      const trace=win.querySelector('[data-a=trace]');if(trace){trace.title=trace.textContent;trace.textContent='Open search tree ↗';}
    });
    experts.querySelectorAll('[data-a=label]').forEach(label=>{
      const wording=label.textContent.replace('moves expected (the position it searched)','moves in reported line (starting position)').replace('(expected, not played)','(reported, not played)');
      if(label.textContent!==wording)label.textContent=wording;
      label.title=wording;
    });
    experts.querySelectorAll('.xrow .sc').forEach(score=>score.title='Alternative scores may be bounds; the displayed order is not an exact ranking of those alternatives.');
    experts.querySelectorAll('.xrow .ln').forEach(line=>{
      if(!line.title.startsWith('Reported search line'))line.title='Reported search line; may be a sufficient cutoff rather than an exact best continuation. '+line.title;
    });
    if(expanded&&!expanded.isConnected){expanded=null;if(backdrop)backdrop.remove();backdrop=null;}
  }
  const observer=new MutationObserver(enhance);observer.observe(experts,{childList:true,subtree:true});enhance();
})();
