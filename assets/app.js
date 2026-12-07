'use strict';
document.documentElement.classList.add('js');
const english=document.documentElement.lang==='en';
const locale=english?'en-CA':'ru-RU';
const themeSelect=document.querySelector('#theme-select');
function rememberTheme(value){document.documentElement.dataset.theme=value;try{const current=new URL(location.href);current.searchParams.set('theme',value);history.replaceState(null,'',current)}catch{};try{localStorage.setItem('northlake-theme',value)}catch{}if(themeSelect)themeSelect.value=value;document.querySelectorAll('a[href]').forEach(a=>{const target=new URL(a.href,location.href);if(target.origin===location.origin&&target.pathname.endsWith('.html')){target.searchParams.set('theme',value);a.href=target.href}})}
if(themeSelect){rememberTheme(document.documentElement.dataset.theme);themeSelect.addEventListener('change',()=>rememberTheme(themeSelect.value))}
document.querySelectorAll('[data-language-switch]').forEach(a=>a.addEventListener('click',()=>{const destination=new URL(a.href,location.href);destination.search=location.search;if(document.querySelector('[data-cedar-menu], [data-campus-atlas], [data-housing]'))destination.hash=location.hash;destination.searchParams.set('theme',document.documentElement.dataset.theme);a.href=destination.href}));
document.querySelectorAll('[data-interest]').forEach(button=>button.addEventListener('click',()=>{const value=button.dataset.interest;document.querySelectorAll('[data-interest]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));document.querySelectorAll('[data-interest-item]').forEach(item=>item.hidden=value!=='all'&&item.dataset.interestItem!==value)}));
const menu=document.querySelector('.menu-toggle');
const nav=document.querySelector('#main-nav-links');
function closeMenu(){if(!menu)return;menu.setAttribute('aria-expanded','false');nav.classList.remove('open')}
menu?.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu?.getAttribute('aria-expanded')==='true'){closeMenu();menu.focus()}});
document.addEventListener('click',e=>{if(menu?.getAttribute('aria-expanded')==='true'&&!e.target.closest('.main-nav'))closeMenu()});
matchMedia('(min-width:801px)').addEventListener('change',closeMenu);

const catalog=document.querySelector('[data-catalog]');
if(catalog){
 const search=catalog.querySelector('#catalog-search');
 const fields=[['faculty','f'],['degree','d'],['species','s']].map(([key,param])=>({key,param,element:catalog.querySelector('#filter-'+key)})).filter(f=>f.element);
 const items=Array.from(catalog.querySelectorAll('[data-catalog-item]'));
 const normalize=value=>value.trim().toLocaleLowerCase().replaceAll('ё','е').normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
 function apply(updateURL=true){
  const query=normalize(search.value);let count=0;
  items.forEach(item=>{const show=normalize(item.dataset.search).includes(query)&&fields.every(f=>!f.element.value||item.dataset[f.key]===f.element.value);item.hidden=!show;if(show)count++});
  catalog.querySelector('[data-result-count]').textContent=english?`${count} of ${items.length} ${catalog.dataset.catalog==='students'?'students':'programmes'}`:`${count} из ${items.length} ${catalog.dataset.catalog==='students'?'студентов':'программ'}`;
  catalog.querySelector('[data-empty]').hidden=count!==0;
  if(updateURL){const url=new URL(location.href);if(search.value)url.searchParams.set('q',search.value);else url.searchParams.delete('q');fields.forEach(f=>{if(f.element.value)url.searchParams.set(f.param,f.element.value);else url.searchParams.delete(f.param)});try{history.replaceState(null,'',url)}catch{}}
 }
 function readURL(){const params=new URLSearchParams(location.search);search.value=params.get('q')||'';fields.forEach(f=>{f.element.value=params.get(f.param)||'';if(f.element.selectedIndex<0)f.element.value=''});apply(false)}
 search.addEventListener('input',()=>apply());fields.forEach(f=>f.element.addEventListener('change',()=>apply()));
 catalog.querySelectorAll('[data-reset]').forEach(button=>button.addEventListener('click',()=>{search.value='';fields.forEach(f=>f.element.value='');apply();search.focus()}));
 window.addEventListener('popstate',readURL);readURL();
}

const markers=Array.from(document.querySelectorAll('[data-map-location]'));
if(markers.length){
 function selectPlace(slug,update=true){
  if(!document.querySelector(`[data-map-panel="${slug}"]`))slug='central-quad';
  markers.forEach(a=>{const active=a.dataset.mapLocation===slug;a.classList.toggle('selected',active);if(active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')});
  document.querySelectorAll('[data-map-panel]').forEach(p=>p.hidden=p.dataset.mapPanel!==slug);
  if(update){const url=new URL(location.href);url.searchParams.set('place',slug);try{history.replaceState(null,'',url)}catch{}}
 }
 markers.forEach(a=>a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button>0)return;e.preventDefault();selectPlace(a.dataset.mapLocation)}));
 document.querySelector('[data-map-reset]')?.addEventListener('click',()=>selectPlace('central-quad'));
 selectPlace(new URLSearchParams(location.search).get('place')||'central-quad',false);
 window.addEventListener('popstate',()=>selectPlace(new URLSearchParams(location.search).get('place')||'central-quad',false));
}

const housingExplorer=document.querySelector('[data-housing]');
if(housingExplorer){
 const choices=[...housingExplorer.querySelectorAll('[data-plan]')];
 const panels=[...housingExplorer.querySelectorAll('[data-plan-panel]')];
 const views=[...housingExplorer.querySelectorAll('[data-housing-view-choice]')];
 const media=housingExplorer.querySelectorAll('[data-housing-view]');
 let plan=housingExplorer.dataset.housing;
 let view='interior';

 function showHousing(){
  for(const choice of choices){
   const active=choice.dataset.plan===plan;
   choice.classList.toggle('active',active);
   choice.setAttribute('aria-pressed',String(active));
  }
  for(const panel of panels) panel.hidden=panel.dataset.planPanel!==plan;
  for(const choice of views) choice.setAttribute('aria-pressed',String(choice.dataset.housingViewChoice===view));
  for(const item of media) item.hidden=item.dataset.housingView!==view;
 }
 function readHousing(){
  const url=new URL(location.href);
  const requested=url.searchParams.get('plan')??url.hash.match(/^#plan-(.+)$/)?.[1];
  plan=choices.some(choice=>choice.dataset.plan===requested)?requested:housingExplorer.dataset.housing;
  view=url.searchParams.get('view')==='plan'?'plan':'interior';
  showHousing();
 }
 function updateHousing(){
  const url=new URL(location.href);
  url.searchParams.set('plan',plan);
  if(view==='plan')url.searchParams.set('view',view);
  else url.searchParams.delete('view');
  if(url.hash.startsWith('#plan-'))url.hash='plan-'+plan;
  try{history.replaceState(null,'',url)}catch{}
  showHousing();
 }
 for(const switcher of housingExplorer.querySelectorAll('[data-housing-switch]')) switcher.hidden=false;
 for(const choice of choices) choice.addEventListener('click',()=>{plan=choice.dataset.plan;updateHousing()});
 for(const choice of views) choice.addEventListener('click',()=>{view=choice.dataset.housingViewChoice;updateHousing()});
 readHousing();
 window.addEventListener('popstate',readHousing);
}

const budget=document.querySelector('[data-budget]');
if(budget){
 const status=budget.querySelector('#budget-status'),home=budget.querySelector('#budget-home');
 const fees={domestic:[24000,32000],international:[36000,48000]},rents={traditional:[7000,9500],suite:[10000,13000],studio:[14000,17000],off:[0,0]};
 function calculate(){const tuition=fees[status.value],rent=rents[home.value];budget.querySelector('#budget-total').textContent=tuition.map((n,i)=>(n+rent[i]).toLocaleString(locale)).join('–');budget.querySelector('#budget-period').textContent=english?(home.value==='off'?'Annual tuition only; off-campus rent is not included':'Academic year: tuition + 8 months of residence'):(home.value==='off'?'Только обучение за год; аренда вне кампуса не включена':'За учебный год: обучение + 8 месяцев жилья')}
 status.addEventListener('change',calculate);home.addEventListener('change',calculate);calculate();
}

// University menu and search have independent focus and controls.
(() => {
  const menuToggle = document.querySelector('.directory-toggle');
  const menuDialog = document.querySelector('#site-directory');
  const searchToggle = document.querySelector('[data-open-site-search]');
  const searchDialog = document.querySelector('#site-search');
  if (!menuToggle || !menuDialog || !searchToggle || !searchDialog) return;

  function enableDialog(trigger, dialog, closeButton) {
    trigger.addEventListener('click', () => {
      dialog.showModal();
      document.body.classList.add('directory-open');
      trigger.setAttribute('aria-expanded', 'true');
    });
    closeButton.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      document.body.classList.remove('directory-open');
      trigger.setAttribute('aria-expanded', 'false');
      trigger.focus();
    });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
    });
  }

  enableDialog(menuToggle, menuDialog, menuDialog.querySelector('[data-close-directory]'));
  enableDialog(searchToggle, searchDialog, searchDialog.querySelector('[data-close-site-search]'));
  menuDialog.addEventListener('click', event => {
    if (event.target.closest('a')) menuDialog.close();
  });

  const normalize = value => value.trim().toLocaleLowerCase().replaceAll('ё', 'е')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const index = [...menuDialog.querySelectorAll('[data-menu-item]')].map(link => ({
    link,
    label: link.textContent.trim(),
    words: normalize(link.textContent),
  }));
  const common = index.filter(entry => /\/(?:university|academics|admissions|campus|student-board)\/index\.html$/.test(entry.link.pathname));
  const input = searchDialog.querySelector('#site-search-input');
  const results = searchDialog.querySelector('#site-search-results');
  const status = searchDialog.querySelector('#site-search-status');

  function showResults() {
    const query = normalize(input.value);
    const words = query.split(/\s+/);
    const matches = query ? index.filter(entry => words.every(word => entry.words.includes(word))) : common;
    if (query) {
      matches.sort((a, b) => Number(b.words.startsWith(query)) - Number(a.words.startsWith(query))
        || a.label.length - b.label.length);
    }
    const shown = matches.slice(0, 12);
    results.replaceChildren(...shown.map(entry => {
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.textContent = entry.label;
      link.href = entry.link.href;
      row.append(link);
      return row;
    }));
    if (!query) status.textContent = english ? 'Popular destinations' : 'Популярные разделы';
    else if (!matches.length) status.textContent = english ? 'No matching pages' : 'Подходящих страниц нет';
    else if (shown.length < matches.length) {
      status.textContent = english ? 'Showing ' + shown.length + ' of ' + matches.length
        : 'Показано ' + shown.length + ' из ' + matches.length;
    } else {
      status.textContent = english ? 'Pages found: ' + matches.length : 'Найдено страниц: ' + matches.length;
    }
  }

  searchToggle.addEventListener('click', () => {
    showResults();
    input.focus();
  });
  input.addEventListener('input', showResults);
  searchDialog.addEventListener('keydown', event => {
    const links = [...results.querySelectorAll('a')];
    const current = links.indexOf(document.activeElement);
    if (document.activeElement === input && event.key === 'Enter' && links.length) {
      event.preventDefault();
      links[0].click();
      return;
    }
    if (!links.length || (current < 0 && document.activeElement !== input)) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      links[Math.min(current + 1, links.length - 1)].focus();
    } else if (event.key === 'ArrowUp' && current >= 0) {
      event.preventDefault();
      (links[current - 1] || input).focus();
    }
  });
})();
