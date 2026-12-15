import {For,Show,createSignal,onCleanup,onMount} from 'solid-js';
import {Pause,Play} from 'lucide-solid';
import movieNight from '../assets/welcome-movie-night.webp';
import spaceAdventure from '../assets/welcome-space-adventure.webp';
import rooftopCinema from '../assets/welcome-rooftop-cinema.webp';
import {createWelcomeClock} from '../core/welcomeClock.ts';

const scenes=[
 {src:movieNight,name:'Movie night',alt:'Friends watching the same dragon-and-castle movie on a television and laptop.',position:'58% 40%'},
 {src:spaceAdventure,name:'Space adventure',alt:'Two anime space explorers and a small robot looking out at a ringed planet.',position:'50% 45%'},
 {src:rooftopCinema,name:'Rooftop cinema',alt:'Two friends beside a glowing film projector above a rainy city.',position:'45% 45%'},
];

export function WelcomeArtwork(){
 const [current,setCurrent]=createSignal(0),[paused,setPaused]=createSignal(false);
 let clock:ReturnType<typeof createWelcomeClock>|undefined;
 const toggleRotation=()=>{
  const next=!paused();setPaused(next);
  if(next)clock?.pause();else clock?.start();
 };
 onMount(()=>{
  clock=createWelcomeClock(()=>setCurrent(index=>(index+1)%scenes.length));clock.start();
  onCleanup(()=>clock?.destroy());
 });
 return <figure class="welcome-art" data-welcome-art role="region" aria-label="Movie and anime scenes">
  <div class="welcome-scene-frame"><For each={scenes}>{(scene,index)=><img src={scene.src} width="1200" height="800" decoding="async"
   alt={current()===index()?scene.alt:''} aria-hidden={current()!==index()} data-active={current()===index()}
   style={{'object-position':scene.position}}/>}</For></div>
  <figcaption><span>Your own screen. A shared evening.</span><div class="welcome-scene-controls" role="group" aria-label="Choose welcome scene">
   <For each={scenes}>{(scene,index)=><button type="button" class="welcome-scene-choice" aria-label={`Show ${scene.name}`} aria-pressed={current()===index()}
    onClick={()=>{setCurrent(index());if(!paused())clock?.start();}}><span/></button>}</For>
   <button type="button" class="welcome-scene-toggle" aria-label={paused()?'Resume scene rotation':'Pause scene rotation'}
    onClick={toggleRotation}><Show when={paused()} fallback={<Pause size={15}/>}><Play size={15}/></Show></button>
  </div></figcaption>
 </figure>;
}
