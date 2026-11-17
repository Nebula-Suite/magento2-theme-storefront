function o(r,t){const e=r.querySelector(':scope > script[type="application/json"]');if(!e||!e.textContent)return t;try{return JSON.parse(e.textContent)??t}catch{return t}}export{o as r};
