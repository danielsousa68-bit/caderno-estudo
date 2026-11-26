const fs=require("fs"),vm=require("vm"),assert=require("assert/strict"),path=require("path");
const ctx={};vm.createContext(ctx);
for(const f of ["dados.js","logica.js"])vm.runInContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8").replace(/^const /gm,"var "),ctx);
const run=c=>{const v=vm.runInContext(c,ctx);return Array.isArray(v)&&typeof v[0]!=="object"?[...v]:v};
let n=0;const t=(name,fn)=>{fn();n++;console.log("ok -",name)};

t("plano sem dias bloqueados",()=>{
  const P=run("PLAN");
  for(const d of ["2026-11-11","2027-02-08","2027-02-10","2027-02-11"])assert.ok(!P.some(p=>p.d===d),d);
  assert.equal(P.length,run("PLAN_BASE").length-4);
  assert.ok(P.some(p=>p.d==="2027-01-04"),"início do período mantém-se");
});
t("nenhuma sessão no dia do teste da disciplina",()=>{
  assert.ok(!run("PLAN").some(p=>run(`isTestDayOf(${JSON.stringify(p.s)},"${p.d}")`)));
});
t("só disciplinas do horário, quinta às 15:30",()=>{
  const S=run("SUBJECTS");
  assert.ok(run("PLAN").every(p=>S.includes(p.s))&&run("TESTS").every(x=>S.includes(x.s)));
  assert.equal(run("SLOT[4]"),"15:30–16:15");
});
t("interrupções, feriados e eventos não são dias de estudo",()=>{
  for(const d of ["2026-12-16","2026-12-21","2027-01-03","2027-03-22","2027-04-01","2026-11-11","2026-12-09"])assert.equal(run(`isStudyDay("${d}")`),false,d);
  assert.equal(run(`isStudyDay("2026-10-28")`),true);
});
t("sessões falhadas: a do teste mais próximo fica com a primeira hora livre",()=>{
  run(`st=emptyState("2026-10-28")`);
  // 28/10 Português, 29/10 Inglês e 02/11 Português falhados (Português a 12/11, Inglês a 16/11)
  const p=run(`recoveryProposals(st,"2026-11-03")`).map(x=>`${x.s}@${x.d}→${x.alvo}`);
  assert.deepEqual([...p],["Português@2026-10-28→2026-11-04","Português@2026-11-02→2026-11-05","Inglês@2026-10-29→2026-11-09"]);
});
t("não recupera no dia do teste nem depois",()=>{
  run(`st=emptyState("2026-10-14")`);
  const p=run(`recoveryProposals(st,"2026-10-16")`);
  // a hora seguinte (19/10) já é depois do teste de Português e é o dia do teste de Geografia
  assert.ok(p.length===2&&p.every(x=>x.alvo===null&&x.motivo==="teste"));
});
t("não recupera numa hora que já tem a mesma disciplina",()=>{
  run(`st=emptyState("2026-11-12")`);
  // Geografia falhada a 12/11; a 16/11 já há Geografia no plano, por isso passa para 18/11
  const p=run(`recoveryProposals(st,"2026-11-13")`);
  assert.equal(p.length,1);assert.equal(p[0].s,"Geografia");assert.equal(p[0].alvo,"2026-11-18");
});
t("aceitar e dispensar resolvem a proposta",()=>{
  run(`st=emptyState("2026-10-28")`);
  run(`for(const p of recoveryProposals(st,"2026-11-03")){p.s==="Inglês"?dismissMissed(st,p):acceptRecovery(st,p)}`);
  assert.equal(run(`recoveryProposals(st,"2026-11-03")`).length,0);
  assert.deepEqual(run(`planOn(st,"2026-11-04").map(p=>p.s+":"+p.tipo)`),["Inglês:plano","Português:recuperacao"]);
});
t("registo cria temas sem duplicados (acentos e maiúsculas)",()=>{
  run(`st=emptyState("2026-10-28");addSession(st,{data:"2026-10-28",disciplina:"História",minutos:45,temas:["Império Romano","imperio romano "],compreensao:2})`);
  assert.equal(run("st.temas.length"),1);assert.equal(run("st.temas[0].nome"),"Império Romano");
  assert.equal(run(`suggestThemes(st,"História","rom").sugestoes[0].nome`),"Império Romano");
  assert.equal(run(`suggestThemes(st,"História","Imperio Romano").parecido`),null,"igual sem acentos conta como o mesmo");
  assert.equal(run(`suggestThemes(st,"História","Império Romamo").parecido.nome`),"Império Romano");
});
t("revisão espaçada 1, 3 e 7 dias e antes do teste",()=>{
  run(`st=emptyState("2026-10-28");addSession(st,{data:"2026-10-28",disciplina:"Português",minutos:45,temas:["Os Lusíadas"],compreensao:2})`);
  assert.equal(run(`reviewsDue(st,"2026-10-28").length`),0);
  assert.equal(run(`reviewsDue(st,"2026-10-29")[0].etapa.tipo`),"1 dia");
  run(`markReviewed(st,st.temas[0],"2026-10-29",1)`);
  assert.equal(run(`reviewsDue(st,"2026-10-30").length`),0);
  assert.equal(run(`reviewsDue(st,"2026-10-31")[0].etapa.tipo`),"3 dias");
  run(`markReviewed(st,st.temas[0],"2026-10-31",1)`);
  assert.equal(run(`reviewsDue(st,"2026-11-04")[0].etapa.tipo`),"7 dias");
  run(`markReviewed(st,st.temas[0],"2026-11-04",1)`);
  // teste de Português a 12/11: janela 09–11/11
  assert.equal(run(`reviewsDue(st,"2026-11-08").length`),0);
  assert.equal(run(`reviewsDue(st,"2026-11-09")[0].etapa.tipo`),"antes do teste");
  assert.equal(run(`reviewsDue(st,"2026-11-12").length`),0,"no dia do teste já não aparece");
});
t("revisão atrasada não salta etapas",()=>{
  run(`st=emptyState("2026-10-28");addSession(st,{data:"2026-10-28",disciplina:"Filosofia",minutos:45,temas:["Lógica"],compreensao:3})`);
  run(`markReviewed(st,st.temas[0],"2026-11-01",2)`); // 1.ª revisão feita tarde
  assert.equal(run(`reviewsDue(st,"2026-11-02")[0].etapa.tipo`),"3 dias");
});
t("relatório mensal",()=>{
  run(`st=emptyState("2026-10-28");addSession(st,{data:"2026-10-28",disciplina:"Português",minutos:50,temas:["Os Lusíadas"],compreensao:3})`);
  const r=run(`monthlyReport(st,"2026-10")`);
  const pt=r.linhas.find(l=>l.s==="Português");assert.equal(pt.feitos,50);assert.equal(pt.planeados,2*45);
  assert.equal(r.confusos[0].nome,"Os Lusíadas");assert.equal(r.testes.length,5);
  assert.match(run(`reportText(monthlyReport(st,"2026-10"))`),/Testes em novembro de 2026/);
});
t("mudança de horário não cria sessões falhadas antigas",()=>{
  run(`st=emptyState("2026-10-12");st.dados="antigo";st.recuperacoes=[{id:"a",d:"2026-12-03",s:"Matemática",origem:"x"},{id:"b",d:"2026-11-02",s:"Matemática",origem:"y"}]`);
  assert.ok(run(`adoptData(st,"2026-11-26")`));
  assert.equal(run("st.inicio"),"2026-11-26");
  assert.deepEqual(run("st.recuperacoes.map(r=>r.id)"),["b"],"recuperações futuras do horário antigo saem");
  assert.equal(run(`recoveryProposals(st,"2026-11-26").length`),0);
  assert.equal(run(`adoptData(st,"2026-11-27")`),false,"só acontece uma vez");
});
t("disciplinas antigas continuam no relatório, a cinzento",()=>{
  run(`st=emptyState("2026-10-12");addSession(st,{data:"2026-10-13",disciplina:"Matemática",minutos:30})`);
  const m=run(`monthlyReport(st,"2026-10")`).linhas.find(l=>l.s==="Matemática");
  assert.equal(m.feitos,30);assert.equal(m.planeados,0);
  assert.equal(run(`colorOf("Matemática")`),"#DADDE3");
  run(`ensureTheme(st,"Matemática","Vetores","2026-10-13")`);
  assert.equal(run(`reviewsDue(st,"2026-11-26").length`),0,"temas de disciplinas antigas não pedem revisão");
});
t("cópia de segurança validada",()=>{
  assert.equal(run(`validateBackup(JSON.parse(JSON.stringify(st)))`),null);
  assert.ok(run(`validateBackup({a:1})`));
});
console.log(`\n${n} testes passaram`);
