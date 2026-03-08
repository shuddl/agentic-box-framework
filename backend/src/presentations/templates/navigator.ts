/**
 * Embedded slide navigator JS — pure vanilla, zero dependencies.
 * Supports: arrow keys, touch swipe, progress dots, N for speaker notes.
 */
export const NAVIGATOR_JS = `
(function(){
  var slides=document.querySelectorAll('.slide');
  var cur=0, total=slides.length, notesOpen=false;
  var dots=document.getElementById('progress-dots');
  var notesPanel=document.getElementById('speaker-notes-panel');

  function buildDots(){
    for(var i=0;i<total;i++){
      var d=document.createElement('span');
      d.className='dot'+(i===0?' active':'');
      d.dataset.i=i;
      d.onclick=function(){go(+this.dataset.i)};
      dots.appendChild(d);
    }
  }

  function go(n){
    if(n<0||n>=total)return;
    slides[cur].classList.remove('active');
    dots.children[cur].classList.remove('active');
    cur=n;
    slides[cur].classList.add('active');
    dots.children[cur].classList.add('active');
    document.querySelector('.slide-track').style.transform='translateX(-'+cur*100+'vw)';
    if(notesOpen) showNotes();
  }

  function showNotes(){
    var sn=slides[cur].dataset.speakerNotes||'';
    notesPanel.querySelector('.notes-content').textContent=sn;
    notesPanel.classList.add('visible');
    notesOpen=true;
  }

  function hideNotes(){notesPanel.classList.remove('visible');notesOpen=false;}

  document.addEventListener('keydown',function(e){
    if(e.key==='ArrowRight'||e.key===' ')go(cur+1);
    else if(e.key==='ArrowLeft')go(cur-1);
    else if(e.key==='n'||e.key==='N'){notesOpen?hideNotes():showNotes();}
    else if(e.key==='Escape')hideNotes();
  });

  var tx=0;
  document.addEventListener('touchstart',function(e){tx=e.touches[0].clientX},{passive:true});
  document.addEventListener('touchend',function(e){
    var dx=e.changedTouches[0].clientX-tx;
    if(Math.abs(dx)>50){dx<0?go(cur+1):go(cur-1);}
  },{passive:true});

  buildDots();
  if(slides[0])slides[0].classList.add('active');
})();
`;
