// Kanadski FWI (Van Wagner 1987), isti kao na Tara Alarm
const EL=[6.5,7.5,9,12.8,13.9,13.9,12.4,10.9,9.4,8,7,6],FLD=[-1.6,-1.6,-1.6,0.9,3.8,5.8,6.4,5,2.4,0.4,-1.6,-1.6];
function fwiStep(T,H,W,P,mon,s){
  H=Math.min(100,Math.max(0,H));W=Math.max(0,W);P=Math.max(0,P);
  let mo=147.2*(101-s.ffmc)/(59.5+s.ffmc);
  if(P>0.5){const rf=P-0.5;let mr=mo+42.5*rf*Math.exp(-100/(251-mo))*(1-Math.exp(-6.93/rf));if(mo>150)mr+=0.0015*(mo-150)**2*Math.sqrt(rf);mo=Math.min(mr,250)}
  const ed=0.942*H**0.679+11*Math.exp((H-100)/10)+0.18*(21.1-T)*(1-Math.exp(-0.115*H));let m;
  if(mo>ed){const ko=0.424*(1-(H/100)**1.7)+0.0694*Math.sqrt(W)*(1-(H/100)**8);m=ed+(mo-ed)*10**(-ko*0.581*Math.exp(0.0365*T))}
  else{const ew=0.618*H**0.753+10*Math.exp((H-100)/10)+0.18*(21.1-T)*(1-Math.exp(-0.115*H));
    if(mo<ew){const k1=0.424*(1-((100-H)/100)**1.7)+0.0694*Math.sqrt(W)*(1-((100-H)/100)**8);m=ew-(ew-mo)*10**(-k1*0.581*Math.exp(0.0365*T))}else m=mo}
  const ffmc=Math.max(0,Math.min(101,59.5*(250-m)/(147.2+m)));
  const rk=1.894*(Math.max(T,-1.1)+1.1)*(100-H)*EL[mon]*1e-4;let pr=s.dmc;
  if(P>1.5){const re=0.92*P-1.27,mo2=20+Math.exp(5.6348-s.dmc/43.43),b=s.dmc<=33?100/(0.5+0.3*s.dmc):s.dmc<=65?14-1.3*Math.log(s.dmc):6.2*Math.log(s.dmc)-17.2;pr=Math.max(0,244.72-43.43*Math.log(mo2+1000*re/(48.77+b*re)-20))}
  const dmc=Math.max(0,pr+rk);
  const pe=Math.max(0,(0.36*(Math.max(T,-2.8)+2.8)+FLD[mon])/2);let dr=s.dc;
  if(P>2.8){const Qr=800*Math.exp(-s.dc/400)+3.937*(0.83*P-1.27);dr=Math.max(0,400*Math.log(800/Qr))}
  const dc=Math.max(0,dr+pe);
  const mo3=147.2*(101-ffmc)/(59.5+ffmc),isi=19.115*Math.exp(mo3*-0.1386)*(1+mo3**5.31/4.93e7)*Math.exp(0.05039*W);
  let bui=dmc<=0.4*dc?0.8*dc*dmc/(dmc+0.4*dc):dmc-(1-0.8*dc/(dmc+0.4*dc))*(0.92+(0.0114*dmc)**1.7);bui=Math.max(0,bui||0);
  const bb=bui<=80?0.1*isi*(0.626*bui**0.809+2):0.1*isi*(1000/(25+108.64*Math.exp(-0.023*bui)));
  const fwi=bb<=1?bb:Math.exp(2.72*(0.434*Math.log(bb))**0.647);
  s.ffmc=ffmc;s.dmc=dmc;s.dc=dc;return {ffmc,bui,isi,fwi};
}
const fwiClass=f=>f<11.2?1:f<21.3?2:f<38?3:f<50?4:5;

// Zajednički proračun za mapu Srbije: koristi ga server (netlify/functions) i stranica /srbija (ugrađen pri izgradnji).
// Ulaz: W = {t, n, z:[[tx,rh,pr,ws,wg] po opštini]} dnevno, AQ = {t0, z:[[pm25],[pm10]] po opštini} po satu (može null).
// Izlaz: {dates, d:[po opštini: [po danu: [požar, kiša, vetar, vazduh, fwi, p24, p72, udar, tmax, vlažnost, pm25, tmin, temperatura]]]}
// zatim: sneg (cm za dan), poledica (0 nema, 1 moguća, 2 ledena kiša, 3 jaka ledena kiša), nivo snega i leda
// na kraju: FFMC (suvoća trave i iglica) i BUI (suvoća šumske stelje), iz istog FWI proračuna
// zatim: polen ... UV, pa vetar: najjači srednji (km/h) i preovlađujući pravac (odakle duva, °)
// zatim: polen (nivo, vrsta 0 jova 1 breza 2 trava 3 pelin 4 ambrozija, zrna/m³), UV (najviši, nivo)
// temperatura: vrućina po tmax (32/35/38/40 °C) ili mraz po tmin (-5/-10/-15/-20 °C), veći od ta dva nivoa
const SR_AQ25=[15,25,50,75],SR_AQ10=[45,50,100,150];
// polen, zrna/m³: drveće i trava / pelin i ambrozija (alergene već pri manjim brojevima)
const SR_PT=[10,50,100,500],SR_PW=[5,20,50,200];
function srAqLv(p25,p10){let l=1;SR_AQ25.forEach((b,i)=>{if(p25>b)l=Math.max(l,i+2)});SR_AQ10.forEach((b,i)=>{if(p10>b)l=Math.max(l,i+2)});return l}
function srAddDays(iso,n){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function srCalc(W,AQ,today){
  const dd=Math.round((Date.parse(today+'T12:00:00Z')-Date.parse(W.t+'T12:00:00Z'))/864e5),i0=Math.max(0,Math.min(W.n-7,dd));
  const dates=Array.from({length:7},(_,k)=>srAddDays(W.t,i0+k));
  let H=null;if(AQ&&AQ.t0){const t=Date.parse(AQ.t0+'Z'),n=AQ.z[0][0].length;H=Array.from({length:n},(_,i)=>new Date(t+i*36e5).toISOString().slice(0,10))}
  const d=W.z.map((z,zi)=>{const [tx,rh,pr,ws,wg,tn,uv,wd,sn,wc,rs]=z,s={ffmc:85,dmc:6,dc:15};
    const F=tx.map((_,i)=>{const dt=new Date(W.t+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()+i);return fwiStep(tx[i]??0,rh[i]??60,(ws[i]??0)*0.7,pr[i]??0,dt.getUTCMonth(),s)});
    return dates.map((dt,k)=>{const i=i0+k,p24=pr[i]??0,p72=p24+(pr[i-1]??0)+(pr[i-2]??0);let wet=0;for(let j=1;j<=7;j++)wet+=pr[i-j]??0;
      let rl=Math.max(p24>=60?4:p24>=40?3:p24>=20?2:1,p72>=120?4:p72>=80?3:p72>=50?2:1);if(wet>40&&p24>=15&&rl<4)rl++;
      const g=wg[i]??0,wl=g>=100?4:g>=80?3:g>=60?2:1,fl=fwiClass(F[i].fwi);
      let al=0,m25=null;if(H){let a=0,b=0,n=0;H.forEach((h,j)=>{if(h!==dt)return;const x=AQ.z[zi][0][j],y=AQ.z[zi][1][j];if(x==null||y==null)return;a+=x;b+=y;n++});if(n>=12){m25=a/n;al=srAqLv(a/n,b/n)}}
      let pl=0,pt=-1,pv=null;if(H&&AQ.z[zi].length>2){const mx=[0,0,0,0,0];let seen=0;H.forEach((h,j)=>{if(h!==dt)return;for(let q=0;q<5;q++){const x=AQ.z[zi][2+q]&&AQ.z[zi][2+q][j];if(x!=null){seen=1;if(x>mx[q])mx[q]=x}}});
        if(seen){pl=1;mx.forEach((x,q)=>{const T=q>=3?SR_PW:SR_PT,l=x>=T[3]?5:x>=T[2]?4:x>=T[1]?3:x>=T[0]?2:1;if(l>pl||(l===pl&&pt>=0&&x>mx[pt])){pl=l;pt=l>1?q:pt}});if(pt>=0)pv=Math.round(mx[pt])}}
      const SN=sn&&sn[i]!=null?Math.round(sn[i]*10)/10:null,snl=SN==null?1:SN>=50?5:SN>=30?4:SN>=15?3:SN>=5?2:1,C=wc?wc[i]:null,ice=(C===67||C===57)?3:(C===66||C===56)?2:(tn&&tn[i]!=null&&tn[i]<=0&&rs&&rs[i]>=1)?1:0;
      const U=uv?uv[i]:null,ul=U==null?0:U>=11?5:U>=8?4:U>=6?3:U>=3?2:1;
      const r1=v=>Math.round(v*10)/10;
      const T=tx[i],N=tn?tn[i]:null,hl=T==null?1:T>=40?5:T>=38?4:T>=35?3:T>=32?2:1,cl=N==null?1:N<=-20?5:N<=-15?4:N<=-10?3:N<=-5?2:1;
      return [fl,rl,wl,al,r1(F[i].fwi),r1(p24),r1(p72),Math.round(g),r1(tx[i]??0),Math.round(rh[i]??0),m25==null?null:r1(m25),N==null?null:r1(N),Math.max(hl,cl),pl,pt,pv,U==null?null:r1(U),ul,ws&&ws[i]!=null?Math.round(ws[i]):null,wd&&wd[i]!=null?Math.round(wd[i]):null,r1(F[i].ffmc),r1(F[i].bui),SN,ice,Math.max(snl,ice?ice+1:1)]})});
  // kiša po nedeljama: 8 nedelja pre danas, najstarija prva (mm)
  const r60=W.z.map(z=>{const pr=z[2];return Array.from({length:8},(_,w)=>{let t=0;for(let j=1;j<=7;j++){const i=i0-(7-w)*7+j-1;t+=pr[i]??0}return Math.round(t)})});
  return {dates,d,r60}}

// sneg na tlu: iz satne prognoze dubine snega (m) upisuje najveću dubinu u cm za svaki dan, na mesto 25
function srSnowDepth(res,H){if(!H)return res;const L=Array.isArray(H)?H:[H];if(L.length!==res.d.length)return res;
  res.d.forEach((Z,zi)=>{const h=L[zi].hourly;if(!h||!h.snow_depth)return;const mx={};h.time.forEach((t,j)=>{const v=h.snow_depth[j];if(v==null)return;const d=t.slice(0,10);mx[d]=Math.max(mx[d]||0,v)});
    res.dates.forEach((d,k)=>{if(Z[k]&&mx[d]!=null)Z[k][25]=Math.round(mx[d]*100)})});return res}

// magla: iz satne vidljivosti (m). Mesta 27 sati ispod 1 km, 28 treća najmanja vidljivost, 29 nivo (1 nema, 2 magla, 3 gusta), 30 i 31 najduži niz od–do (sat)
// Traže se bar 3 sata, jer model često spusti vidljivost na sat-dva i kad magle nema.
function srFog(res,H){if(!H)return res;const L=Array.isArray(H)?H:[H];if(L.length!==res.d.length)return res;
  res.d.forEach((Z,zi)=>{const h=L[zi].hourly;if(!h||!h.visibility)return;const D={};h.time.forEach((t,j)=>{const v=h.visibility[j];if(v!=null)(D[t.slice(0,10)]=D[t.slice(0,10)]||[]).push([+t.slice(11,13),v])});
    res.dates.forEach((d,k)=>{const a=D[d],v=Z[k];if(!v||!a||a.length<12)return;while(v.length<27)v.push(null);const s=a.map(x=>x[1]).sort((x,y)=>x-y),n=s.filter(x=>x<1000).length;
      let b=null,c=null;a.forEach(([hh,x])=>{if(x<1000){c=c&&c[1]===hh?[c[0],hh+1]:[hh,hh+1];if(!b||c[1]-c[0]>b[1]-b[0])b=c}else c=null});
      v[27]=n;v[28]=Math.round(s[2]/10)*10;v[29]=n<3?1:s[2]<200?3:2;v[30]=b?b[0]:null;v[31]=b?b[1]:null})});return res}
export { srCalc, srAqLv, fwiStep, fwiClass, srSnowDepth, srFog };
