(() => {
  'use strict';
  const address = '0x02f21307449D8C9f2824a463DD749D7F88269EDe';
  const runtimeHash = '4360c06037a4d73b0775d3a340b410a6f1a67cb8520db1b4e70c1397c123b225';
  const imageHash = '1d1a6f2b4740f21b35565628f20622f73bf5a6952fefd0f68651ef3201479ea5';
  const liveSite = 'https://penny07777.github.io/usdz-bsc/';
  const el = id => document.getElementById(id);
  const add = el('add'), copy = el('copy'), list = el('wallet'), manual = el('manual');
  const providers = [];
  let busy = false;
  function note(text, level = '') {
    el('status').textContent = text;
    el('status').dataset.level = level;
  }
  if (el('contract').textContent !== address || window.top !== window.self) {
    note('Open the original USD.z page in a separate tab and check the contract.', 'warn'); return;
  }
  function announce(provider, name) {
    if (!provider || typeof provider.request !== 'function' || providers.some(w => w.provider === provider)) return;
    const label = String(name || 'Browser wallet').replace(/[^\p{L}\p{N} ._()\-]/gu, '').trim().slice(0, 46) || 'Browser wallet';
    providers.push({provider});
    list.add(new Option(label, String(providers.length - 1)));
    el('choose').hidden = providers.length < 2;
  }
  window.addEventListener('eip6963:announceProvider', event => {
    const d = event.detail;
    if (d && d.info && typeof d.info.name === 'string') announce(d.provider, d.info.name);
  });
  function discover() {
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    if (!providers.length && window.ethereum) {
      const options = window.ethereum.providers;
      if (Array.isArray(options) && options.length) options.forEach((p,i) => announce(p,'Browser wallet ' + (i+1)));
      else announce(window.ethereum, 'Browser wallet');
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy) discover(); });
  window.addEventListener('ethereum#initialized', discover, {once:true});
  discover();
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(address); copy.textContent = 'Copied'; }
    catch {
      const range = document.createRange(); range.selectNodeContents(el('contract'));
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
      note('Address selected. Copy it, then paste it into the custom token field.');
    }
    setTimeout(() => { copy.textContent = 'Copy'; }, 1900);
  });
  async function sha256(bytes) {
    const result = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2,'0')).join('');
  }
  function onBNB(chainId) { return typeof chainId === 'string' && /^0x0*38$/i.test(chainId); }
  function read(p, method, params = []) {
    let timer;
    return Promise.race([p.request({method, params}), new Promise((_,reject) => {
      timer = setTimeout(() => reject(new Error('Read timed out')), 15500);
    })]).finally(() => clearTimeout(timer));
  }
  async function validateLogo() {
    const local = new URL('./logo.png', location.href);
    const res = await fetch(local, {credentials:'omit', cache:'no-cache', redirect:'error', signal:AbortSignal.timeout(12000)});
    if (!res.ok || !/^image\/png\b/i.test(res.headers.get('content-type') || '')) return false;
    return (await sha256(await res.arrayBuffer())) === imageHash;
  }
  add.hidden = false;
  add.addEventListener('click', async () => {
    if (busy) return;
    discover();
    if (!providers.length) {
      note('No wallet detected. Open this page in a wallet browser or use manual import below.', 'warn');
      manual.open = true; return;
    }
    const isProject = new URL('./',location.href).href === liveSite;
    const preview = location.protocol === 'http:' && ['127.0.0.1','localhost'].includes(location.hostname);
    if (!isProject && !preview) { note('Use the published HTTPS page for wallet imports, or copy the contract address.', 'warn'); return; }
    const p = providers[list.selectedIndex]?.provider;
    if (!p) return;
    let promptSent = false, chainChanged = false;
    const changed = () => { chainChanged = true; };
    busy = add.disabled = list.disabled = true;
    try {
      if (typeof p.on === 'function' && typeof p.removeListener === 'function') p.on('chainChanged',changed);
      note('Checking the network, token contract and logo…');
      if (!onBNB(await read(p, 'eth_chainId'))) {
        note('Select BNB Smart Chain (chain ID 56) in your wallet, then try again.', 'warn'); return;
      }
      const [code, imageOK] = await Promise.all([read(p,'eth_getCode',[address,'latest']),validateLogo()]);
      if (!imageOK) { note('The logo did not match the published image. Import stopped.', 'warn'); return; }
      if (typeof code !== 'string' || !/^0x[0-9a-fA-F]{3572}$/.test(code) ||
          await sha256(Uint8Array.from(code.slice(2).match(/../g), x=>parseInt(x,16))) !== runtimeHash) {
        note('The contract code did not match USD.z. Import stopped.', 'warn'); return;
      }
      if (!onBNB(await read(p, 'eth_chainId')) || chainChanged) {
        note('The wallet network changed. Check that BNB Smart Chain is selected and try again.', 'warn'); return;
      }
      note('Review the token import in your wallet. No signature or spending permission is needed.');
      promptSent = true;
      const added = await p.request({method:'wallet_watchAsset',params:{type:'ERC20',options:{
        address, symbol:'USD.z', decimals:18, image:liveSite + 'logo.png'
      }}});
      if (added === true) note('Your wallet confirmed the import. Check its token list. The wallet controls the icon.', 'ok');
      else if (added === false) note('Your wallet did not add the token.');
      else note('No confirmation received. Check your wallet’s token list.');
    } catch (err) {
      if (err?.code === 4001) note('Request cancelled.');
      else if (err?.code === -32002) note('A wallet request is already open. Check your wallet.');
      else {
        note(promptSent ? 'The wallet did not confirm the import. Check its token list or import manually.' : 'This wallet could not confirm the network, contract or logo. No import was requested.', 'warn');
        manual.open = true;
      }
    } finally {
      busy = add.disabled = list.disabled = false;
      if (typeof p.removeListener === 'function') p.removeListener('chainChanged',changed);
    }
  });
})();
