const scenes = [
  ['cliff-home', '海边的家', 'House by the sea', '我想有一间面朝大海的工作房。傍晚合上电脑，去海边走走，或者骑上摩托车去兜风。', 'I want a study overlooking the sea. At sunset I’d close my laptop and head out for a walk or a ride on my motorcycle.', '37%'],
  ['cliff-gym', '健身房', 'Gym', '练完最后一组，推开玻璃门。几步之外就是露台，能吹到海风。', 'One last set, then I’d slide the doors open and step out into the breeze.', '36%'],
  ['shot0', '草坡', 'Dunes', '从家门口到海边，我想留一条穿过草丛的窄路。', 'I’d like a narrow path through the grass, all the way from my door to the beach.', '36%'],
  ['shot1', '浪边', 'Shore', '沿着浪边往前走。回过头，刚才的脚印已经被海水抹平了。', 'A little farther along the waterline, I’d turn around to find my footprints washed away.', '10%'],
  ['shot2', '潮池', 'Tide pool', '礁石挡住了太阳，脚边的一小片水里却有整片晚霞。', 'The rocks hide the sun. The little pool at my feet holds the whole evening sky.', '53%'],
  ['shot3', '日落', 'Sunset', '有时候，来海边只是想在这儿坐一会儿。', 'Sometimes I’d come down here just to sit for a while.', '50%']
];
const el = id => document.getElementById(id);
const labels = {
  navAbout: ['关于', 'About'], navEducation: ['教育', 'Education'],
  navExperience: ['经历', 'Experience'], navResearch: ['研究', 'Research'],
  navBlog: ['博客', 'Blog'], navLife: ['理想生活', 'Ideal Life'], navContact: ['联系', 'Contact']
};
const descriptions = [
  ['从书桌看向木露台、泳池和日落时的海湾', 'A desk overlooking a wooden terrace, pool and bay at sunset'],
  ['深蹲架、哑铃和面海的跑步机与爬楼机', 'A power rack and dumbbells beside a treadmill and stair climber facing the ocean'],
  ['草坡间的沙径通向海湾', 'A sandy path through the grass down to the bay'],
  ['浪花漫过映着落日的湿沙', 'Waves washing over wet sand in the evening light'],
  ['礁石间的潮池倒映着晚霞', 'Clouds reflected in a tide pool among the rocks'],
  ['太阳沉入海平线，海面留下一道金光', 'A golden reflection as the sun dips below the horizon']
];
let english = false, dark = false, current = 0;
function restorePreferences() {
  try {
    english = localStorage.getItem('bz-language-v2') === 'en';
    dark = localStorage.getItem('bz-theme') === 'dark';
  } catch { /* The gallery works without persistent storage. */ }
  paint();
}
function savePreference(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Keep the choice for this visit. */ }
  paint();
}
const thumbs = scenes.map((entry,i)=>{
  const button=document.createElement('button');
  const img=document.createElement('img');
  img.src=entry[0]+'.webp';
  img.alt='';
  button.append(img,document.createElement('span'));
  button.onclick=()=>showScene(i);
  el('gallery').append(button);
  return button;
});
function showScene(i){
  current=(i+scenes.length)%scenes.length;
  const entry=scenes[current];
  el('place').textContent=entry[english?2:1];
  el('line').textContent=entry[english?4:3];
  el('scene').src=entry[0]+'.webp';
  el('scene').alt=descriptions[current][english?1:0];
  el('scene').style.objectPosition=entry[5]+' center';
  el('counter').textContent=String(current+1).padStart(2,'0')+' / '+String(scenes.length).padStart(2,'0');
  thumbs.forEach((btn,n)=>btn.setAttribute('aria-current',String(n===current)));
}
function paint(){
  document.documentElement.lang=english?'en':'zh-CN';
  document.documentElement.dataset.theme=dark?'dark':'light';
  document.title=english?'Ideal Life · Bo Zhu':'理想生活 · 朱波';
  el('language').innerHTML=english?'中<span class="divider">/</span><b>EN</b>':'<b>中</b><span class="divider">/</span>EN';
  el('language').ariaLabel=english?'切换到中文':'Switch to English';
  el('theme').title=el('theme').ariaLabel=english?'Switch theme':'切换明暗主题';
  document.querySelector('meta[name="theme-color"]').content=dark?'#161d19':'#f8f9f5';
  el('skip').textContent=english?'Skip to content':'跳至正文';
  document.querySelector('nav').ariaLabel=english?'Main navigation':'主导航';
  document.querySelectorAll('nav a[data-i18n]').forEach(a=>a.textContent=labels[a.dataset.i18n][english?1:0]);
  document.querySelector('.landscape').ariaLabel=english?'Ideal life concepts':'理想生活概念图';
  if(el('walk'))el('walk').querySelector('span').textContent=english?'Explore in 3D':'进入 3D 漫步';
  el('chapter').textContent=english?'Ideal Life':'理想生活';
  el('kind').textContent=english?'Concept art':'概念图';
  el('prev').ariaLabel=english?'Previous scene':'上一张';
  el('next').ariaLabel=english?'Next scene':'下一张';
  el('gallery').ariaLabel=english?'Choose a scene':'选择场景';
  thumbs.forEach((b,i)=>b.lastChild.textContent=scenes[i][english?2:1]);
  showScene(current);
}
el('language').onclick=()=>{english=!english;savePreference('bz-language-v2',english?'en':'zh')};
el('theme').onclick=()=>{dark=!dark;savePreference('bz-theme',dark?'dark':'light')};
el('prev').onclick=()=>showScene(current-1);
el('next').onclick=()=>showScene(current+1);
document.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey)return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    showScene(current+(e.key==='ArrowRight'?1:-1));
    if(thumbs.includes(document.activeElement)) thumbs[current].focus({preventScroll:true});
  }
});
let start;
const area=document.querySelector('.landscape');
area.addEventListener('touchstart',e=>{start=e.touches.length===1&&!e.target.closest('button,a')?e.touches[0]:null},{passive:true});
area.addEventListener('touchcancel',()=>{start=null},{passive:true});
area.addEventListener('touchend',e=>{
  if(!start)return;
  const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
  if(Math.abs(dx)>48&&Math.abs(dx)>1.4*Math.abs(dy))showScene(current+(dx<0?1:-1));
  start=null;
},{passive:true});
window.addEventListener('pageshow',event=>{if(event.persisted)restorePreferences()});
restorePreferences();
