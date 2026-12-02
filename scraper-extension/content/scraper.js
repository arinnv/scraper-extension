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

  // ═══════════════════════════════════════════════════════════
  // HOVER (Cepat: ~1 Detik)
  // ═══════════════════════════════════════════════════════════
  async function hoverAndReadMeta(anchor) {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const target = anchor.querySelector('img') || anchor;
    
    target.scrollIntoView({ block: 'center' });
    await sleep(200); // Dipercepat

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

    await sleep(500); // Tunggu overlay hover muncul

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
    await sleep(100); // Dipercepat

    return { likes, totalComments };
  }

  // ═══════════════════════════════════════════════════════════
  // EKSTRAK USERNAME (Media Dihapus)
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
  // LOGIKA UTAMA SCRAPING (Dipercepat)
  // ═══════════════════════════════════════════════════════════
  async function executeScrapingLogic(config, sendProgress) {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const humanDelay = (min = 600, max = 1200) => sleep(Math.floor(Math.random() * (max - min + 1) + min)); // Jeda dipercepat
    
    let MAX_POSTS = parseInt(config.quota, 10);
    if (isNaN(MAX_POSTS) || MAX_POSTS < 1) MAX_POSTS = 2;
    
    const MAX_COMMENTS = 18; 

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

      // A. HOVER (Likes & Total Comments)
      const { likes, totalComments } = await hoverAndReadMeta(anchor);
      
      // B. BUKA OVERLAY
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      
      let dialog = null;
      for (let t = 0; t < 15; t++) {
        await sleep(300); // Dipercepat
        dialog = document.querySelector('div[role="dialog"]');
        if (dialog && dialog.querySelector('article')) break;
      }

      if (!dialog) {
        sendProgress(`Gagal membuka overlay (${id})`, 'error');
        continue;
      }

      await sleep(1000); // Jeda render overlay dipercepat

      const article = dialog.querySelector('article');
      const username = extractUsername(article);
      
      const mainTime = article.querySelector('time[datetime]');
      const postDatetime = mainTime ? mainTime.getAttribute('datetime') : null;
      
      let postCaption = '';
      const h1 = article.querySelector('h1');
      if (h1) postCaption = h1.innerText.trim();

      // C. EKSTRAKSI KOMENTAR
      const scrollableDivs = Array.from(article.querySelectorAll('div')).filter(d => {
        const style = window.getComputedStyle(d);
        return (style.overflowY === 'scroll' || style.overflowY === 'auto') && d.scrollHeight > d.clientHeight;
      });
      const commentContainer = scrollableDivs.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || article;

      const comments = [];
      const seen = new Set();
      let noNewCommentsCount = 0;
      let loopCount = 0;

      // Loop maksimal 10x untuk efisiensi
      while (comments.length < MAX_COMMENTS && noNewCommentsCount < 3 && loopCount < 10) {
        loopCount++;
        
        // 1. KLIK "LOAD MORE"
        const allButtons = Array.from(article.querySelectorAll('button, div[role="button"]'));
        let clickedLoadMore = false;

        for (const btn of allButtons) {
          const svg = btn.querySelector('svg');
          const ariaLabel = svg ? (svg.getAttribute('aria-label') || '') : (btn.getAttribute('aria-label') || '');
          const btnText = btn.innerText || '';
          if (/load more|muat lebih|more comments|komentar lainnya/i.test(ariaLabel + btnText)) {
            btn.click();
            await humanDelay(1200, 1800); // Dipercepat
            clickedLoadMore = true;
            break; 
          }
        }

        // // 2. KLIK "VIEW REPLIES"
        // const replyBtns = Array.from(article.querySelectorAll('button, span[role="button"]')).filter(b => {
        //   const t = b.innerText?.toLowerCase() || '';
        //   return (t.includes('view replies') || t.includes('lihat balasan') || t.includes('view more replies')) && !b.dataset.scraped;
        // });
        // for (const btn of replyBtns) {
        //    btn.click();
        //    btn.dataset.scraped = 'true';
        //    await humanDelay(600, 1000); // Dipercepat
        // }

        // 2. KLIK "VIEW REPLIES" (Strategi Brutal)
        // Cari semua tombol/span yang mengandung teks "View replies" atau "Lihat balasan"
        const replyBtns = Array.from(article.querySelectorAll('button, span[role="button"], li button div span')).filter(b => {
          const t = (b.innerText || '').toLowerCase();
          // Cek apakah mengandung kata kunci, dan belum pernah diklik
          return (t.includes('view replies') || t.includes('lihat balasan') || t.includes('view more replies')) && !b.dataset.scraped;
        });

        for (const btn of replyBtns) {
           // Pastikan kita mengklik elemen <button> terluarnya, bukan sekadar <span> di dalamnya
           const actualButton = btn.closest('button') || btn;
           actualButton.click();
           
           // Tandai agar tidak diklik dua kali
           btn.dataset.scraped = 'true';
           if (actualButton !== btn) actualButton.dataset.scraped = 'true';
           
           // Beri waktu jeda agar balasan benar-benar termuat ke DOM
           await humanDelay(1500, 2500); 
        }

        // 3. EKSTRAK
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
          await humanDelay(1000, 1500); // Dipercepat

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

      // D. TUTUP OVERLAY
      const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
      if (closeBtn) {
        (closeBtn.closest('div[role="button"]') || closeBtn).click();
      } else {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      }
      
      for (let t = 0; t < 10; t++) {
        await sleep(200); // Dipercepat
        if (!document.querySelector('div[role="dialog"]')) break;
      }

      await sleep(800); // Jeda antar postingan dipercepat
    }

    return results;
  }
}


// // content/scraper.js

// if (!window.__IG_SCRAPER_INJECTED__) {
//   window.__IG_SCRAPER_INJECTED__ = true;

//   chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
//     if (request.action === 'START_SCRAPE') {
//       runScraper(request.config);
//       sendResponse({ status: 'started' });
//       return true;
//     }
//   });

//   async function runScraper(config) {
//     const sendProgress = (msg, type = 'info') => {
//       chrome.runtime.sendMessage({ action: 'SCRAPE_PROGRESS', message: msg, type });
//     };

//     try {
//       sendProgress('Memulai pencarian link postingan...');
//       const results = await executeScrapingLogic(config, sendProgress);
      
//       sendProgress(`Selesai! Berhasil mengambil ${results.length} postingan.`, 'success');
//       chrome.runtime.sendMessage({ action: 'SCRAPE_DONE', results: results });

//     } catch (error) {
//       console.error(error);
//       sendProgress(`Error: ${error.message}`, 'error');
//       chrome.runtime.sendMessage({ action: 'SCRAPE_ERROR', error: error.message });
//     }
//   }

//   // ═══════════════════════════════════════════════════════════
//   // FUNGSI BANTU: HOVER UNTUK MENGAMBIL LIKES & TOTAL KOMENTAR
//   // ═══════════════════════════════════════════════════════════
//   async function hoverAndReadMeta(anchor) {
//     const sleep = (ms) => new Promise(r => setTimeout(r, ms));
//     const target = anchor.querySelector('img') || anchor;
    
//     // Scroll ke elemen agar posisi hover tepat
//     target.scrollIntoView({ block: 'center' });
//     await sleep(400);

//     const rect = target.getBoundingClientRect();
//     const x = rect.left + rect.width / 2;
//     const y = rect.top + rect.height / 2;
//     const opts = {
//       bubbles: true, cancelable: true, view: window,
//       clientX: x, clientY: y, pointerType: 'mouse', isPrimary: true,
//     };

//     target.dispatchEvent(new PointerEvent('pointerover', opts));
//     target.dispatchEvent(new PointerEvent('pointerenter', opts));
//     target.dispatchEvent(new PointerEvent('pointermove', opts));
//     target.dispatchEvent(new MouseEvent('mouseover', opts));
//     target.dispatchEvent(new MouseEvent('mousemove', opts));

//     await sleep(700); // Tunggu overlay hover muncul

//     const overlays = Array.from(
//       document.querySelectorAll('div[style*="rgba(0, 0, 0, 0.7)"]')
//     );
//     const hit = overlays.find(div => {
//       const r = div.getBoundingClientRect();
//       return Math.abs(r.left - rect.left) < 50 && Math.abs(r.top - rect.top) < 50;
//     });

//     let likes = '', totalComments = '';
//     if (hit) {
//       const lines = hit.innerText.split('\n').map(s => s.trim()).filter(Boolean);
//       const clean = s => s.replace(/[^0-9KM.,]/gi, '');
//       if (lines.length >= 2) { 
//         likes = clean(lines[0]); 
//         totalComments = clean(lines[1]); 
//       }
//       else if (lines.length === 1) { 
//         likes = clean(lines[0]); 
//       }
//     }

//     // Matikan hover agar tidak mengganggu
//     target.dispatchEvent(new MouseEvent('mouseout', opts));
//     target.dispatchEvent(new PointerEvent('pointerout', opts));
//     await sleep(300);

//     return { likes, totalComments };
//   }

//   // ═══════════════════════════════════════════════════════════
//   // FUNGSI BANTU: EKSTRAK USERNAME & MEDIA DARI OVERLAY
//   // ═══════════════════════════════════════════════════════════
//   function extractMainPostInfo(article) {
//     // // 1. Username
//     // let username = null;
//     // const header = article.querySelector('header');
//     // const scope = header || article;

//     // for (const a of scope.querySelectorAll('a[role="link"], a')) {
//     //   const href = a.getAttribute('href') || '';
//     //   const txt  = (a.innerText || '').trim();
//     //   if (/^\/[A-Za-z0-9._]+\/?$/.test(href) && txt && txt.length < 40 && !txt.includes('\n')) {
//     //     username = txt;
//     //     break;
//     //   }
//     // }

//     // // 2. Media (Image / Video)
//     // const medias = [];
//     // const pushMedia = (m) => {
//     //   if (!m.url) return;
//     //   if (medias.some(x => x.url === m.url)) return;
//     //   medias.push(m);
//     // };

//     // // Cari Video
//     // article.querySelectorAll('video').forEach(v => {
//     //   const src = v.getAttribute('src') || v.querySelector('source')?.src || v.currentSrc;
//     //   if (src) pushMedia({ type: 'video', url: src });
//     // });

//     // // Cari Gambar (filter avatar kecil)
//     // article.querySelectorAll('img').forEach(img => {
//     //   const src = img.getAttribute('src') || img.currentSrc || '';
//     //   if (!src) return;
//     //   const w = img.naturalWidth || 0;
//     //   const h = img.naturalHeight || 0;
      
//     //   // Abaikan avatar (ukurannya kecil)
//     //   const isAvatar = (w > 0 && w <= 150) || (h > 0 && h <= 150);
//     //   if (isAvatar) return;
      
//     //   // Pastikan ini media post (dari CDN Instagram/Facebook)
//     //   if (w === 0 && !/cdninstagram|fbcdn/i.test(src)) return;
//     //   pushMedia({ type: 'image', url: src, width: w, height: h });
//     // });

//     // return { username, medias };
  
//     // 1. Username
    
//     let username = null;
//     const header = article.querySelector('header');
//     const scope = header || article;

//     for (const a of scope.querySelectorAll('a[role="link"], a')) {
//       const href = a.getAttribute('href') || '';
//       const txt  = (a.innerText || '').trim();
//       if (/^\/[A-Za-z0-9._]+\/?$/.test(href) && txt && txt.length < 40 && !txt.includes('\n')) {
//         username = txt;
//         break;
//       }
//     }

//     // 2. Media (HANYA GAMBAR, VIDEO DIABAIKAN)
//     const medias = [];
//     const pushMedia = (m) => {
//       if (!m.url) return;
//       if (medias.some(x => x.url === m.url)) return;
//       medias.push(m);
//     };

//     // Cari Gambar (filter avatar kecil dan link blob)
//     article.querySelectorAll('img').forEach(img => {
//       const src = img.getAttribute('src') || img.currentSrc || '';
      
//       // Abaikan jika kosong atau menggunakan protokol blob:
//       if (!src || src.startsWith('blob:')) return;
      
//       const w = img.naturalWidth || 0;
//       const h = img.naturalHeight || 0;
      
//       // Abaikan avatar (ukurannya kecil)
//       const isAvatar = (w > 0 && w <= 150) || (h > 0 && h <= 150);
//       if (isAvatar) return;
      
//       // Pastikan ini media post (dari CDN Instagram/Facebook)
//       if (w === 0 && !/cdninstagram|fbcdn/i.test(src)) return;
      
//       pushMedia({ type: 'image', url: src, width: w, height: h });
//     });

//     return { username, medias };
//   }


//   // ═══════════════════════════════════════════════════════════
//   // LOGIKA UTAMA SCRAPING
//   // ═══════════════════════════════════════════════════════════
//   async function executeScrapingLogic(config, sendProgress) {
//     const sleep = (ms) => new Promise(r => setTimeout(r, ms));
//     const humanDelay = (min = 1200, max = 2000) => sleep(Math.floor(Math.random() * (max - min + 1) + min));
    
//     let MAX_POSTS = parseInt(config.quota, 10);
//     if (isNaN(MAX_POSTS) || MAX_POSTS < 1) MAX_POSTS = 2;
    
//     const MAX_COMMENTS = 18; // Batas maksimal komentar yang ditarik per postingan

//     sendProgress(`Mencari maksimal ${MAX_POSTS} link postingan...`);
    
//     const allLinks = document.querySelectorAll('a[role="link"][href*="/p/"], a[role="link"][href*="/reel/"]');
//     const lockedPostIds = new Set();
    
//     for (const a of allLinks) {
//       if (!a.querySelector('img')) continue; 
//       const href = a.getAttribute('href') || '';
//       const m = href.match(/\/(p|reel)\/([A-Za-z0-9_-]+)/);
//       if (m) {
//         lockedPostIds.add(m[2]); 
//         if (lockedPostIds.size >= MAX_POSTS) break; 
//       }
//     }
    
//     const idArray = Array.from(lockedPostIds);
//     if (idArray.length === 0) throw new Error('Tidak ada postingan ditemukan.');
    
//     sendProgress(`Ditemukan ${idArray.length} postingan. Mulai memproses...`);
//     const results = [];

//     for (let i = 0; i < idArray.length; i++) {
//       const id = idArray[i];
//       sendProgress(`Memproses postingan ${i + 1}/${idArray.length} (${id})...`);

//       let anchor = document.querySelector(`a[href*="/p/${id}/"], a[href*="/reel/${id}/"]`);
//       if (!anchor) continue;

//       // --- A. HOVER (Ambil Likes & Total Komentar) ---
//       sendProgress(`Membaca likes & total komentar (${id})...`);
//       const { likes, totalComments } = await hoverAndReadMeta(anchor);
      
//       // --- B. BUKA OVERLAY ---
//       anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      
//       let dialog = null;
//       for (let t = 0; t < 20; t++) {
//         await sleep(400);
//         dialog = document.querySelector('div[role="dialog"]');
//         if (dialog && dialog.querySelector('article')) break;
//       }

//       if (!dialog) {
//         sendProgress(`Gagal membuka overlay untuk ${id}`, 'error');
//         continue;
//       }

//       await sleep(2000); 

//       const article = dialog.querySelector('article');
      
//       // --- C. EKSTRAK INFO UTAMA (Username, Media, Caption, Tanggal) ---
//       const { username, medias } = extractMainPostInfo(article);
      
//       const mainTime = article.querySelector('time[datetime]');
//       const postDatetime = mainTime ? mainTime.getAttribute('datetime') : null;
      
//       let postCaption = '';
//       const h1 = article.querySelector('h1');
//       if (h1) postCaption = h1.innerText.trim();

//       // --- D. EKSTRAKSI KOMENTAR ---
//       sendProgress(`Mengambil komentar (${id})...`);
      
//       const scrollableDivs = Array.from(article.querySelectorAll('div')).filter(d => {
//         const style = window.getComputedStyle(d);
//         return (style.overflowY === 'scroll' || style.overflowY === 'auto') && d.scrollHeight > d.clientHeight;
//       });
//       const commentContainer = scrollableDivs.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || article;

//       const comments = [];
//       const seen = new Set();
      
//       let noNewCommentsCount = 0;
//       let loopCount = 0;

//       while (comments.length < MAX_COMMENTS && noNewCommentsCount < 4 && loopCount < 15) {
//         loopCount++;
        
//         // 1. KLIK "LOAD MORE"
//         const allButtons = Array.from(article.querySelectorAll('button, div[role="button"]'));
//         let clickedLoadMore = false;

//         for (const btn of allButtons) {
//           const svg = btn.querySelector('svg');
//           const ariaLabel = svg ? (svg.getAttribute('aria-label') || '') : (btn.getAttribute('aria-label') || '');
//           const btnText = btn.innerText || '';
//           const isLoadMore = /load more|muat lebih|more comments|komentar lainnya/i.test(ariaLabel + btnText);

//           if (isLoadMore) {
//             btn.click();
//             await humanDelay(2000, 3000); 
//             clickedLoadMore = true;
//             break; 
//           }
//         }

//         // 2. KLIK "VIEW REPLIES"
//         const replyBtns = Array.from(article.querySelectorAll('button, span[role="button"]')).filter(b => {
//           const t = b.innerText?.toLowerCase() || '';
//           return (t.includes('view replies') || t.includes('lihat balasan') || t.includes('view more replies')) && !b.dataset.scraped;
//         });
//         for (const btn of replyBtns) {
//            btn.click();
//            btn.dataset.scraped = 'true';
//            await humanDelay(1000, 1500);
//         }

//         // 3. EKSTRAK KOMENTAR
//         const times = Array.from(article.querySelectorAll('time[datetime]'));
//         let newInThisLoop = 0;

//         for (const time of times) {
//           if (comments.length >= MAX_COMMENTS) break;
//           if (time === mainTime) continue;

//           let node = time.closest('li') || time.parentElement;
//           if (!node || seen.has(node)) continue;
          
//           const h3 = node.querySelector('h3');
//           if (!h3) continue;

//           seen.add(node);
          
//           let text = null;
//           let sib = h3.nextElementSibling;
//           if (sib && sib.innerText.trim()) {
//             text = sib.innerText.trim();
//             text = text.replace(/\n?\d+\s*likes?/gi, '').replace(/\n?Reply\b/gi, '').replace(/\n+/g, ' ').trim();
//           }

//           if (text && text.length > 0) {
//             comments.push({
//               account: h3.innerText.trim(),
//               text: text,
//               datetime: time.getAttribute('datetime')
//             });
//             newInThisLoop++;
//           }
//         }

//         // 4. SCROLL
//         if (!clickedLoadMore) {
//           const previousScrollTop = commentContainer.scrollTop;
//           commentContainer.scrollBy({ top: 800, behavior: 'smooth' });
//           await humanDelay(1500, 2500); 

//           if (newInThisLoop === 0 && commentContainer.scrollTop === previousScrollTop) {
//              noNewCommentsCount++;
//           } else {
//              noNewCommentsCount = 0;
//           }
//         }
//       }

//       // --- E. SUSUN DATA AKHIR POSTINGAN ---
//       results.push({
//         id,
//         url: `https://www.instagram.com/p/${id}/`,
//         username: username,
//         media: medias,
//         likes: likes,
//         commentsCount: totalComments, // Menggunakan data dari hover
//         scrapedCommentsCount: comments.length, // Jaga-jaga jika ingin tahu berapa yang ditarik
//         postDatetime,
//         postCaption,
//         comments
//       });

//       // Tutup Overlay
//       const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
//       if (closeBtn) {
//         (closeBtn.closest('div[role="button"]') || closeBtn).click();
//       } else {
//         document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
//       }
      
//       for (let t = 0; t < 15; t++) {
//         await sleep(300);
//         if (!document.querySelector('div[role="dialog"]')) break;
//       }

//       await sleep(1500); 
//     }

//     return results;
//   }
// }