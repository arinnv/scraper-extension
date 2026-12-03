// content/scraper.js

if (!window.__IG_SCRAPER_INJECTED__) {
  window.__IG_SCRAPER_INJECTED__ = true;

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'START_SCRAPE') {
      runScraper(request.config);
      sendResponse({ status: 'started' });
      return true;
    }
  });

  async function runScraper(config) {
    const sendProgress = (msg, type = 'info') => {
      chrome.runtime.sendMessage({ action: 'SCRAPE_PROGRESS', message: msg, type });
    };

    try {
      sendProgress('Memulai pencarian link postingan...');
      const results = await executeScrapingLogic(config, sendProgress);
      
      sendProgress(`Selesai! Berhasil mengambil ${results.length} postingan.`, 'success');
      chrome.runtime.sendMessage({ action: 'SCRAPE_DONE', results: results });

    } catch (error) {
      console.error(error);
      sendProgress(`Error: ${error.message}`, 'error');
      chrome.runtime.sendMessage({ action: 'SCRAPE_ERROR', error: error.message });
    }
  }

  async function expandAllThreads(article, sleep) {
    let clickCount = 0;
    let consecutiveNoChange = 0;

    while (clickCount < 30 && consecutiveNoChange < 3) {
      // 1. Cari HANYA elemen <button> (jangan span/div) yang teksnya mengandung "View replies"
      const allButtons = Array.from(article.querySelectorAll('button'));
      
      const viewRepliesBtns = allButtons.filter(btn => {
        const t = (btn.innerText || '').toLowerCase();
        // Hanya cari yang mengandung "view replies" (jangan sampai salah klik "hide replies")
        return (t.includes('view replies') || t.includes('lihat balasan') || t.includes('view more replies'));
      });

      if (viewRepliesBtns.length === 0) {
         break; // Selesai, tidak ada View replies lagi
      }

      let clickedInThisLoop = 0;

      // Klik satu per satu
      for (const btn of viewRepliesBtns) {
         console.log('[IG-Scraper] Mengklik View Replies:', btn.innerText);
         
         btn.click(); // Langsung klik button-nya, bukan span di dalamnya
         
         clickedInThisLoop++;
         clickCount++;
         
         // Jeda 1.5 detik agar React selesai memuat balasan
        //  await sleep(1500); 
         await sleep(800); 
      }

      if (clickedInThisLoop > 0) {
         consecutiveNoChange = 0;
         await sleep(1200); // Jeda ekstra setelah sekumpulan tombol diklik
      } else {
         // Jika tidak ada yang diklik, scroll ke bawah untuk mencari tombol baru
         const scrollableDivs = Array.from(article.querySelectorAll('div')).filter(d => {
           const style = window.getComputedStyle(d);
           return (style.overflowY === 'scroll' || style.overflowY === 'auto') && d.scrollHeight > d.clientHeight;
         });
         const commentContainer = scrollableDivs.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || article;
         
         commentContainer.scrollBy({ top: 500, behavior: 'smooth' });
         await sleep(1000);
         consecutiveNoChange++;
      }
    }
  }

  // ═══════════════════════════════════════════════════════════
  // HOVER (Cepat)
  // ═══════════════════════════════════════════════════════════
  async function hoverAndReadMeta(anchor) {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const target = anchor.querySelector('img') || anchor;
    
    target.scrollIntoView({ block: 'center' });
    await sleep(200); 

    const rect = target.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const opts = {
      bubbles: true, cancelable: true, view: window,
      clientX: x, clientY: y, pointerType: 'mouse', isPrimary: true,
    };

    target.dispatchEvent(new PointerEvent('pointerover', opts));
    target.dispatchEvent(new PointerEvent('pointerenter', opts));
    target.dispatchEvent(new PointerEvent('pointermove', opts));
    target.dispatchEvent(new MouseEvent('mouseover', opts));
    target.dispatchEvent(new MouseEvent('mousemove', opts));

    await sleep(500);

    const overlays = Array.from(document.querySelectorAll('div[style*="rgba(0, 0, 0, 0.7)"]'));
    const hit = overlays.find(div => {
      const r = div.getBoundingClientRect();
      return Math.abs(r.left - rect.left) < 50 && Math.abs(r.top - rect.top) < 50;
    });

    let likes = '', totalComments = '';
    if (hit) {
      const lines = hit.innerText.split('\n').map(s => s.trim()).filter(Boolean);
      const clean = s => s.replace(/[^0-9KM.,]/gi, '');
      if (lines.length >= 2) { likes = clean(lines[0]); totalComments = clean(lines[1]); }
      else if (lines.length === 1) { likes = clean(lines[0]); }
    }

    target.dispatchEvent(new MouseEvent('mouseout', opts));
    target.dispatchEvent(new PointerEvent('pointerout', opts));
    await sleep(100);

    return { likes, totalComments };
  }

  // ═══════════════════════════════════════════════════════════
  // EKSTRAK USERNAME
  // ═══════════════════════════════════════════════════════════
  function extractUsername(article) {
    let username = null;
    const header = article.querySelector('header');
    const scope = header || article;

    for (const a of scope.querySelectorAll('a[role="link"], a')) {
      const href = a.getAttribute('href') || '';
      const txt  = (a.innerText || '').trim();
      if (/^\/[A-Za-z0-9._]+\/?$/.test(href) && txt && txt.length < 40 && !txt.includes('\n')) {
        username = txt;
        break;
      }
    }
    return username;
  }

  // ═══════════════════════════════════════════════════════════
  // LOGIKA UTAMA SCRAPING
  // ═══════════════════════════════════════════════════════════
  async function executeScrapingLogic(config, sendProgress) {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const humanDelay = (min = 800, max = 1200) => sleep(Math.floor(Math.random() * (max - min + 1) + min));
    
    let MAX_POSTS = parseInt(config.quota, 10);
    if (isNaN(MAX_POSTS) || MAX_POSTS < 1) MAX_POSTS = 2;
    
    const MAX_COMMENTS = 50; 

    sendProgress(`Mencari maksimal ${MAX_POSTS} link postingan...`);
    
    const allLinks = document.querySelectorAll('a[role="link"][href*="/p/"], a[role="link"][href*="/reel/"]');
    const lockedPostIds = new Set();
    
    for (const a of allLinks) {
      if (!a.querySelector('img')) continue; 
      const href = a.getAttribute('href') || '';
      const m = href.match(/\/(p|reel)\/([A-Za-z0-9_-]+)/);
      if (m) {
        lockedPostIds.add(m[2]); 
        if (lockedPostIds.size >= MAX_POSTS) break; 
      }
    }
    
    const idArray = Array.from(lockedPostIds);
    if (idArray.length === 0) throw new Error('Tidak ada postingan ditemukan.');
    
    sendProgress(`Ditemukan ${idArray.length} postingan. Mulai memproses...`);
    const results = [];

    for (let i = 0; i < idArray.length; i++) {
      const id = idArray[i];
      sendProgress(`Memproses ${i + 1}/${idArray.length} (${id})...`);

      let anchor = document.querySelector(`a[href*="/p/${id}/"], a[href*="/reel/${id}/"]`);
      if (!anchor) continue;

      const { likes, totalComments } = await hoverAndReadMeta(anchor);
      
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      
      let dialog = null;
      for (let t = 0; t < 15; t++) {
        await sleep(300);
        dialog = document.querySelector('div[role="dialog"]');
        if (dialog && dialog.querySelector('article')) break;
      }

      if (!dialog) {
        sendProgress(`Gagal membuka overlay (${id})`, 'error');
        continue;
      }

      await sleep(1500); 

      const article = dialog.querySelector('article');
      const username = extractUsername(article);
      
      const mainTime = article.querySelector('time[datetime]');
      const postDatetime = mainTime ? mainTime.getAttribute('datetime') : null;
      
      let postCaption = '';
      const h1 = article.querySelector('h1');
      if (h1) postCaption = h1.innerText.trim();

      // --- D. EKSTRAKSI KOMENTAR (DENGAN EXPAND THREAD) ---
      const scrollableDivs = Array.from(article.querySelectorAll('div')).filter(d => {
        const style = window.getComputedStyle(d);
        return (style.overflowY === 'scroll' || style.overflowY === 'auto') && d.scrollHeight > d.clientHeight;
      });
      const commentContainer = scrollableDivs.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || article;

      const comments = [];
      const seen = new Set();
      let noNewCommentsCount = 0;
      let loopCount = 0;

      while (comments.length < MAX_COMMENTS && noNewCommentsCount < 3 && loopCount < 15) {
        loopCount++;
        
        // // 1. KLIK "LOAD MORE COMMENTS" UTAMA
        // const allButtons = Array.from(article.querySelectorAll('button, div[role="button"]'));
        // let clickedLoadMore = false;

        // for (const btn of allButtons) {
        //   const svg = btn.querySelector('svg');
        //   const ariaLabel = svg ? (svg.getAttribute('aria-label') || '') : (btn.getAttribute('aria-label') || '');
        //   const btnText = btn.innerText || '';
        //   if (/load more|muat lebih|more comments|komentar lainnya/i.test(ariaLabel + btnText) && !btn.dataset.scrapedLoadMore) {
        //     btn.click();
        //     btn.dataset.scrapedLoadMore = 'true';
        //     await humanDelay(1000, 1500); 
        //     clickedLoadMore = true;
        //     break; 
        //   }
        // }
        


        // --- CEK KUOTA DINI ---
        // Jika komentar sudah mencapai target, langsung hentikan loop!
        if (comments.length >= MAX_COMMENTS) {
            break;
        }

        // 1. KLIK "LOAD MORE COMMENTS"
        const allButtons = Array.from(article.querySelectorAll('button, div[role="button"]'));
        let clickedLoadMore = false;

        for (const btn of allButtons) {
          const svg = btn.querySelector('svg');
          const ariaLabel = svg ? (svg.getAttribute('aria-label') || '') : (btn.getAttribute('aria-label') || '');
          const btnText = btn.innerText || '';
          if (/load more|muat lebih|more comments|komentar lainnya/i.test(ariaLabel + btnText)) {
            btn.click();
            await humanDelay(800, 1200); 
            clickedLoadMore = true;
            break; 
          }
        }

        // Cek kuota lagi sebelum buka thread
        if (comments.length >= MAX_COMMENTS) break;




        // 2. BUKA SEMUA THREAD (VIEW REPLIES)
        // Fungsi ini akan menekan semua "View replies" secara agresif sampai tidak ada lagi
        await expandAllThreads(article, sleep);

        // 3. EKSTRAK KOMENTAR
        const times = Array.from(article.querySelectorAll('time[datetime]'));
        let newInThisLoop = 0;

        for (const time of times) {
          if (comments.length >= MAX_COMMENTS) break;
          if (time === mainTime) continue;

          let node = time.closest('li') || time.parentElement;
          if (!node || seen.has(node)) continue;
          
          const h3 = node.querySelector('h3');
          if (!h3) continue;

          seen.add(node);
          
          let text = null;
          let sib = h3.nextElementSibling;
          if (sib && sib.innerText.trim()) {
            text = sib.innerText.trim();
            text = text.replace(/\n?\d+\s*likes?/gi, '').replace(/\n?Reply\b/gi, '').replace(/\n+/g, ' ').trim();
          }

          if (text && text.length > 0) {
            comments.push({
              account: h3.innerText.trim(),
              text: text,
              datetime: time.getAttribute('datetime')
            });
            newInThisLoop++;
          }
        }

        // 4. SCROLL
        if (!clickedLoadMore) {
          const previousScrollTop = commentContainer.scrollTop;
          commentContainer.scrollBy({ top: 800, behavior: 'smooth' });
          await humanDelay(800, 1200); 

          if (newInThisLoop === 0 && commentContainer.scrollTop === previousScrollTop) {
             noNewCommentsCount++;
          } else {
             noNewCommentsCount = 0;
          }
        }
      }

      results.push({
        id,
        url: `https://www.instagram.com/p/${id}/`,
        username: username,
        likes: likes,
        commentsCount: totalComments,
        scrapedCommentsCount: comments.length,
        postDatetime,
        postCaption,
        comments
      });

      // Tutup Overlay
      const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
      if (closeBtn) {
        (closeBtn.closest('div[role="button"]') || closeBtn).click();
      } else {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      }
      
      for (let t = 0; t < 10; t++) {
        await sleep(200); 
        if (!document.querySelector('div[role="dialog"]')) break;
      }

      await sleep(800); 
    }

    return results;
  }
}