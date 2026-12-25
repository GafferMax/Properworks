import{g as r}from"./index.xgxdCp6f.js?dpl=dpl_3hTDEzovHyQvpy3orjUrmyLUUGof";function s(t,{triggerRatio:e=.75,onEnter:i}={}){function n(){if(!t.isConnected)return;const a=t.getBoundingClientRect();if(a.top<=window.innerHeight*e&&a.bottom>=0){i?.(t);return}requestAnimationFrame(n)}requestAnimationFrame(n)}class g{el;constructor(e){if(!e)throw new Error("TextShine requires a valid HTMLElement");this.el=e,this.init()}init(){Object.assign(this.el.style,{position:"relative",background:`
				linear-gradient(120deg, #aaa 0%, #aaa 45%, #fff 50%, #aaa 55%, #aaa 100%),
				linear-gradient(120deg, rgba(255,255,255,0) 40%, rgba(255,255,255,0.25) 50%, rgba(255,255,255,0) 60%)
			`,backgroundSize:"250% 100%, 250% 100%",backgroundRepeat:"no-repeat",backgroundClip:"text",WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent",color:"transparent"})}animate(e=!0){const i=r.timeline().fromTo(this.el,{backgroundPositionX:"15%, 15%"},{backgroundPositionX:"100%, 100%",duration:.8,ease:"circ.inOut"});return e&&i.to(this.el,{backgroundImage:`
					linear-gradient(120deg, #fff 0%, #fff 45%, #fff 50%, #fff 55%, #fff 100%),
					linear-gradient(120deg, rgba(255,255,255,0) 40%, rgba(255,255,255,0.25) 50%, rgba(255,255,255,0) 60%)
				`,duration:.25,ease:"none"},.6),i}}export{g as T,s as o};
