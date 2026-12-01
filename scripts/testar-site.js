// Testes do site no navegador, sem tocar em nada real: o webhook do n8n e o ViaCEP são simulados.
// Confere: movimento completo, movimento reduzido, página sem JavaScript, GSAP fora do ar,
// e que o formulário manda ao n8n os mesmos campos de sempre.
// Uso: PW=<caminho do playwright-core> [CHROMIUM=<caminho do chrome>] node scripts/testar-site.js site <pasta-de-saida>
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require(process.env.PW || 'playwright-core');
const [pasta, saida] = process.argv.slice(2);
const tipos = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
const cache = {};
function viaCurl(url) {
  if (cache[url]) return cache[url];
  const arq = path.join(saida, '.f' + Object.keys(cache).length);
  const tipo = execFileSync('curl', ['-sS', '-m', '30', '-A', 'Mozilla/5.0 Chrome/140', '-o', arq, '-w', '%{content_type}', url]).toString();
  return (cache[url] = { tipo, corpo: fs.readFileSync(arq) });
}
const ok = [], falhas = [];
const conferir = (nome, cond, extra) => (cond ? ok : falhas).push(nome + (extra ? ' :: ' + extra : ''));

(async () => {
  fs.mkdirSync(saida, { recursive: true });
  const srv = http.createServer((q, r) => {
    let p = path.join(pasta, decodeURIComponent(q.url.split('?')[0]));
    if (p.endsWith('/')) p += 'index.html';
    fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': tipos[path.extname(p)] || 'application/octet-stream' }); r.end(d); });
  }).listen(0);
  const base = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

  async function abrir(opcoes, url) {
    const ctx = await b.newContext(Object.assign({ viewport: { width: 1440, height: 900 } }, opcoes));
    const page = await ctx.newPage();
    const erros = [], envios = [];
    page.on('pageerror', (e) => erros.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    await page.route('**/*', async (route) => {
      const u = route.request().url();
      if (u.startsWith(base)) return route.continue();
      if (u.includes('/webhook/behold-inscricao')) { envios.push(route.request().postData()); return route.fulfill({ status: 200, body: '{"ok":true}' }); }
      if (u.includes('viacep.com.br')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ logradouro: 'Rua Teste', bairro: 'Centro', localidade: 'Taboão da Serra', uf: 'SP' }) });
      if (/fonts\.(googleapis|gstatic)\.com/.test(u)) { try { const r = viaCurl(u); return route.fulfill({ status: 200, contentType: r.tipo, body: r.corpo, headers: { 'access-control-allow-origin': '*' } }); } catch (e) { return route.abort(); } }
      return route.abort();
    });
    await page.goto(url || base, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1800);
    return { ctx, page, erros, envios };
  }

  // 1) movimento completo: conteúdo some antes e aparece depois; cenas presas existem; formulário envia o mesmo payload
  {
    const { ctx, page, erros, envios } = await abrir({});
    conferir('sem erros no console (completo)', erros.length === 0, erros.join(' | '));
    const classes = await page.evaluate(() => document.documentElement.className);
    conferir('classe mov ativa', /\bmov\b/.test(classes), classes);
    conferir('GSAP carregou', await page.evaluate(() => !!window.__beholdMov));
    const pins = await page.evaluate(() => document.querySelectorAll('.pin-spacer').length);
    conferir('duas cenas presas (pico e mapa)', pins === 2, String(pins));
    const opAbertura = await page.evaluate(() => getComputedStyle(document.querySelector('.abertura blockquote')).opacity);
    conferir('abertura terminou visível', opAbertura === '1', opAbertura);
    // rola tudo devagar para disparar as revelações e confere que nada ficou invisível
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < total; y += 400) { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(60); }
    await page.waitForTimeout(1500);
    const invisiveis = await page.evaluate(() => Array.from(document.querySelectorAll('[data-r], [data-r="lista"] > *')).filter((e) => +getComputedStyle(e).opacity < 0.99).map((e) => e.tagName + '.' + e.className + ' ' + e.textContent.trim().slice(0, 30)));
    conferir('tudo visível depois de rolar', invisiveis.length === 0, invisiveis.join(' | '));
    // barra: some ao descer, volta ao subir
    await page.evaluate(() => window.scrollTo({ top: 3000, behavior: 'instant' })); await page.waitForTimeout(400);
    await page.mouse.wheel(0, 300); await page.waitForTimeout(500);
    const escondida = await page.evaluate(() => document.querySelector('.barra').classList.contains('escondida'));
    await page.mouse.wheel(0, -300); await page.waitForTimeout(500);
    const voltou = await page.evaluate(() => !document.querySelector('.barra').classList.contains('escondida'));
    conferir('barra some ao descer e volta ao subir', escondida && voltou, `${escondida}/${voltou}`);
    // chip escolhe a frente
    await page.click('.chip[data-frente="Mídia"]'); await page.waitForTimeout(1200);
    conferir('chip marca a frente no formulário', (await page.inputValue('#f-frente')) === 'Mídia');
    conferir('chip fica pressionado', (await page.getAttribute('.chip[data-frente="Mídia"]', 'aria-pressed')) === 'true');
    // envio vazio: mostra erros e foca o primeiro campo
    await page.click('.botao-enviar'); await page.waitForTimeout(300);
    conferir('envio vazio mostra erro no nome', (await page.textContent('#e-nome')).length > 0);
    conferir('foco vai para o primeiro erro', (await page.evaluate(() => document.activeElement.id)) === 'f-nome');
    conferir('nada foi enviado com erro', envios.length === 0);
    // LGPD desmarcado: mensagem própria
    await page.fill('#f-nome', 'Maria'); await page.fill('#f-sobrenome', 'Teste');
    await page.fill('#f-telefone', '11912345678');
    conferir('máscara do telefone', (await page.inputValue('#f-telefone')) === '(11) 91234-5678', await page.inputValue('#f-telefone'));
    await page.fill('#f-email', 'Maria@Exemplo.com');
    await page.fill('#f-cep', '06147100'); await page.waitForTimeout(500);
    conferir('CEP preenche a rua (ViaCEP simulado)', (await page.inputValue('#f-rua')) === 'Rua Teste');
    conferir('CEP preenche o estado', (await page.inputValue('#f-estado')) === 'SP');
    await page.fill('#f-numero', '120'); await page.fill('#f-igreja', 'Igreja Teste');
    await page.uncheck('#f-lgpd'); await page.click('.botao-enviar'); await page.waitForTimeout(300);
    conferir('LGPD desmarcado mostra aviso', (await page.textContent('#e-lgpd')).length > 0);
    await page.check('#f-lgpd'); await page.click('.botao-enviar'); await page.waitForTimeout(1200);
    conferir('um envio feito', envios.length === 1, String(envios.length));
    const campos = envios[0] ? Array.from(new URLSearchParams(envios[0]).keys()) : [];
    const esperado = ['nome', 'sobrenome', 'telefone', 'email', 'cep', 'endereco', 'numero', 'bairro', 'cidade', 'uf', 'igreja', 'ministerio', 'site', 'telefone_e164', 'consentimento', 'evento', 'enviado_em'];
    conferir('payload com os mesmos campos e ordem', JSON.stringify(campos) === JSON.stringify(esperado), campos.join(','));
    const d = envios[0] ? Object.fromEntries(new URLSearchParams(envios[0])) : {};
    conferir('payload: valores', d.email === 'maria@exemplo.com' && d.telefone_e164 === '+5511912345678' && d.ministerio === 'Mídia' && d.uf === 'SP' && d.consentimento === 'sim' && d.evento === 'Behold Movement', JSON.stringify(d));
    const msg = await page.textContent('#estado');
    conferir('mensagem de sucesso', /Inscrição recebida, Maria!/.test(msg), msg);
    conferir('botão volta ao normal', (await page.textContent('.botao-enviar .rotulo-botao')) === 'Enviar inscrição');
    await ctx.close();
  }

  // 2) movimento reduzido (preferência do sistema): sem cenas presas, tudo aparece
  {
    const { ctx, page, erros } = await abrir({ reducedMotion: 'reduce' });
    conferir('sem erros no console (reduzido)', erros.length === 0, erros.join(' | '));
    conferir('classe reduz ativa', await page.evaluate(() => document.documentElement.classList.contains('reduz')));
    conferir('sem cenas presas no reduzido', (await page.evaluate(() => document.querySelectorAll('.pin-spacer').length)) === 0);
    const total = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < total; y += 500) { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(40); }
    await page.waitForTimeout(1000);
    const invisiveis = await page.evaluate(() => Array.from(document.querySelectorAll('[data-r], [data-r="lista"] > *')).filter((e) => +getComputedStyle(e).opacity < 0.99).length);
    conferir('tudo visível no reduzido', invisiveis === 0, String(invisiveis));
    const transformados = await page.evaluate(() => Array.from(document.querySelectorAll('[data-r]')).filter((e) => getComputedStyle(e).transform !== 'none').length);
    conferir('sem deslocamento no reduzido', transformados === 0, String(transformados));
    await page.evaluate(() => window.scrollTo({ top: document.querySelector('.pico').offsetTop, behavior: 'instant' }));
    await page.screenshot({ path: path.join(saida, 'reduzido-pico.png') });
    await ctx.close();
  }

  // 3) sem JavaScript: tudo visível, cenas no estado final
  {
    const { ctx, page } = await abrir({ javaScriptEnabled: false });
    const html = await page.content();
    conferir('sem JS: página carrega', html.includes('Cinco frentes'));
    await page.screenshot({ path: path.join(saida, 'semjs-topo.png') });
    await page.evaluate(() => window.scrollTo({ top: document.querySelector('.mapa-cena').offsetTop, behavior: 'instant' }));
    await page.screenshot({ path: path.join(saida, 'semjs-mapa.png') });
    await ctx.close();
  }

  // 4) próximo treinamento: escondido sem data, visível com data futura, escondido de novo depois dela
  async function comTreinamento(inicio) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const html = fs.readFileSync(path.join(pasta, 'index.html'), 'utf8');
    if (inicio !== null && !html.includes('inicio: "",')) throw new Error('CONFIG.PROXIMO_TREINAMENTO.inicio não está vazio no index.html');
    await page.route('**/*', (route) => {
      const u = route.request().url();
      if (u === base) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: inicio === null ? html : html.replace('inicio: "",', `inicio: "${inicio}",`) });
      if (u.startsWith(base)) return route.continue();
      return route.abort();
    });
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ escondido: document.getElementById('treino').hidden, data: document.getElementById('treino-data').textContent, hora: document.getElementById('treino-horario').textContent }));
    await ctx.close();
    return r;
  }
  const fmt = (d) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 16); // horário de Brasília, sem fuso
  const semData = await comTreinamento(null);
  conferir('treinamento escondido sem data', semData.escondido, JSON.stringify(semData));
  const futuro = await comTreinamento(fmt(new Date(Date.now() + 10 * 86400e3)).slice(0, 11) + '20:30');
  conferir('treinamento aparece com data futura', !futuro.escondido && /^[A-ZÇ][a-zçá-]+(-feira)?, \d{1,2} de [a-zç]+$/.test(futuro.data) && futuro.hora === '20h30', JSON.stringify(futuro));
  const passado = await comTreinamento(fmt(new Date(Date.now() - 4 * 3600e3)));
  conferir('treinamento some depois que a data passa', passado.escondido, JSON.stringify(passado));

  // 5) GSAP fora do ar: a página volta ao estático (tudo visível)
  {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const erros = [];
    page.on('pageerror', (e) => erros.push(String(e)));
    await page.route('**/*', (route) => {
      const u = route.request().url();
      if (u.includes('/vendor/gsap/')) return route.abort();
      if (u.startsWith(base)) return route.continue();
      return route.abort();
    });
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForTimeout(800);
    const cls = await page.evaluate(() => document.documentElement.className);
    const op = await page.evaluate(() => getComputedStyle(document.querySelector('.abertura blockquote')).opacity);
    conferir('sem GSAP: volta ao estático na hora', !/\b(js|mov)\b/.test(cls) && op === '1', cls + ' op=' + op);
    await ctx.close();
  }

  await b.close(); srv.close();
  console.log('OK (' + ok.length + '):\n  ' + ok.join('\n  '));
  console.log('FALHAS (' + falhas.length + '):\n  ' + falhas.join('\n  '));
  process.exit(falhas.length ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(2); });
