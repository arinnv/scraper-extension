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
        // debug button view replies
        //  console.log('[IG-Scraper] Mengklik View Replies:', btn.innerText);
         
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

    // Fungsi untuk mengecek apakah teks cocok dengan filter Hashtag/Keyword
  function isTextMatching(text, hashtags, keywords) {
    if (!text) return false;
    
    // Ubah ke huruf kecil agar pencarian tidak case-sensitive
    const lowerText = text.toLowerCase();
    
    // 1. Cek Keyword (Jika user mengisi keyword, teks harus mengandung salah satu)
    let keywordMatch = false;
    if (keywords && keywords.length > 0) {
      keywordMatch = keywords.some(kw => lowerText.includes(kw.toLowerCase()));
      if (!keywordMatch) return false; // Jika ada filter keyword tapi tidak cocok, langsung gugur
    } else {
      keywordMatch = true; // Jika tidak ada filter keyword, anggap cocok
    }

    // 2. Cek Hashtag (Jika user mengisi hashtag, teks harus mengandung salah satu)
    let hashtagMatch = false;
    if (hashtags && hashtags.length > 0) {
      // Bersihkan input user, buang tanda # jika ada
      const cleanHashtags = hashtags.map(h => h.replace('#', '').toLowerCase());
      // Cari pola #hashtag di dalam teks
      hashtagMatch = cleanHashtags.some(tag => lowerText.includes(`#${tag}`));
      if (!hashtagMatch) return false; // Jika ada filter hashtag tapi tidak cocok, langsung gugur
    } else {
      hashtagMatch = true; // Jika tidak ada filter hashtag, anggap cocok
    }

    return true; // Lolos semua filter
  }

  // ═══════════════════════════════════════════════════════════
  // FUNGSI BANTU: EKSTRAK MEDIA (GAMBAR / VIDEO) DI OVERLAY
  // ═══════════════════════════════════════════════════════════
  function extractMedia(article) {
    let mediaUrl = '';
    let mediaType = 'none';

    // 1. Cek Video (Prioritas Utama)
    // Video biasanya memiliki atribut src atau currentSrc
    const videoEl = article.querySelector('video');
    if (videoEl) {
      const src = videoEl.getAttribute('src') || videoEl.querySelector('source')?.src || videoEl.currentSrc;
      if (src) {
        mediaUrl = src;
        mediaType = 'video';
        // Catatan: Jika src berawalan 'blob:', URL ini bersifat sementara.
      }
    }

    // 2. Cek Gambar (Jika tidak ada video)
    // Gambar utama biasanya berada di dalam div[role="button"] atau div dengan ukuran besar
    if (!mediaUrl) {
      const imgElements = Array.from(article.querySelectorAll('img'));
      
      // Cari gambar yang ukurannya besar (bukan avatar)
      const mainImage = imgElements.find(img => {
        const src = img.getAttribute('src') || '';
        // Filter: minimal 300px, atau dari CDN instagram
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        const isLarge = w > 300 || h > 300;
        const isCdn = /cdninstagram|fbcdn/i.test(src) && !src.startsWith('blob:');
        return (isLarge || isCdn) && img.alt !== 'Profil foto';
      });

      if (mainImage) {
        const src = mainImage.getAttribute('src') || mainImage.currentSrc;
        if (src && !src.startsWith('blob:')) {
           mediaUrl = src;
           mediaType = 'image';
        }
      }
    }

    return { mediaUrl, mediaType };
  }

  // ═══════════════════════════════════════════════════════════
  // LOGIKA UTAMA SCRAPING
  // ═══════════════════════════════════════════════════════════
    async function executeScrapingLogic(config, sendProgress) {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const humanDelay = (min = 800, max = 1200) => sleep(Math.floor(Math.random() * (max - min + 1) + min));
    
    let MAX_POSTS = parseInt(config.quota, 10);
    if (isNaN(MAX_POSTS) || MAX_POSTS < 1) MAX_POSTS = 2;
    
    const MAX_COMMENTS = parseInt(config.maxComments, 10) || 25; 
    const filterHashtags = config.hashtags || [];
    const filterKeywords = config.keywords || [];

    sendProgress(`Mencari maksimal ${MAX_POSTS} link postingan...`);
    
    // ... (AUTO-SCROLL PROFIL SAMA SEPERTI SEBELUMNYA) ...
    const uniquePostIds = new Set();
    let scrollAttempts = 0;
    while (uniquePostIds.size < MAX_POSTS && scrollAttempts < 10) {
      const allLinks = document.querySelectorAll('a[role="link"][href*="/p/"], a[role="link"][href*="/reel/"]');
      for (const a of allLinks) {
        if (!a.querySelector('img')) continue; 
        const href = a.getAttribute('href') || '';
        const m = href.match(/\/(p|reel)\/([A-Za-z0-9_-]+)/);
        if (m) {
          uniquePostIds.add(m[2]); 
          if (uniquePostIds.size >= MAX_POSTS) break; 
        }
      }
      if (uniquePostIds.size < MAX_POSTS) {
        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
        await sleep(2000); 
        scrollAttempts++;
      }
    }
    
    const idArray = Array.from(uniquePostIds);
    if (idArray.length === 0) throw new Error('Tidak ada postingan ditemukan.');
    
    sendProgress(`Ditemukan ${idArray.length} postingan. Mulai memproses...`);
    const results = [];

    for (let i = 0; i < idArray.length; i++) {
      const id = idArray[i];
      sendProgress(`Memproses ${i + 1}/${idArray.length} (${id})...`);

      let anchor = document.querySelector(`a[href*="/p/${id}/"], a[href*="/reel/${id}/"]`);
      if (!anchor) continue;

      // Buka Overlay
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

      await sleep(1200); 

      const article = dialog.querySelector('article');
      
      // Ambil Caption untuk Filter
      let postCaption = '';
      const h1 = article.querySelector('h1');
      if (h1) postCaption = h1.innerText.trim();

      // TAMBAHKAN INI UNTUK MENGAMBIL MEDIA
      const { mediaUrl, mediaType } = extractMedia(article);

      // ========================================================
      // FILTER 1: CEK CAPTION POSTINGAN UTAMA
      // ========================================================
      if (!isTextMatching(postCaption, filterHashtags, filterKeywords)) {
         sendProgress(`Skip ${id}: Caption tidak cocok dengan filter.`, 'info');
         
         // Tutup Overlay
         const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
         if (closeBtn) (closeBtn.closest('div[role="button"]') || closeBtn).click();
         else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
         
         await sleep(1000);
         continue; // Lanjut ke postingan berikutnya (Early Exit)
      }

      // Jika lolos filter caption, baru ambil data lengkap
      const { likes, totalComments } = await hoverAndReadMeta(anchor); // Hover dilakukan setelah validasi agar hemat waktu
      const username = extractUsername(article);
      
      const mainTime = article.querySelector('time[datetime]');
      const postDatetime = mainTime ? mainTime.getAttribute('datetime') : null;

      // --- EKSTRAKSI KOMENTAR ---
      const scrollableDivs = Array.from(article.querySelectorAll('div')).filter(d => {
        const style = window.getComputedStyle(d);
        return (style.overflowY === 'scroll' || style.overflowY === 'auto') && d.scrollHeight > d.clientHeight;
      });
      const commentContainer = scrollableDivs.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || article;

      const comments = [];
      const seen = new Set();
      let noNewCommentsCount = 0;
      let loopCount = 0;

      while (comments.length < MAX_COMMENTS && noNewCommentsCount < 3 && loopCount < 20) {
        loopCount++;
        
        let clickedLoadMore = false;

        if (comments.length >= MAX_COMMENTS) break;

        // 1. KLIK "LOAD MORE COMMENTS"
        const allButtons = Array.from(article.querySelectorAll('button, div[role="button"]'));
        for (const btn of allButtons) {
          const svg = btn.querySelector('svg');
          const ariaLabel = svg ? (svg.getAttribute('aria-label') || '') : (btn.getAttribute('aria-label') || '');
          const btnText = btn.innerText || '';
          if (/load more|muat lebih|more comments|komentar lainnya/i.test(ariaLabel + btnText)) {
            btn.click();
            await humanDelay(1000, 1500); 
            clickedLoadMore = true;
            break; 
          }
        }

        if (comments.length >= MAX_COMMENTS) break;

        // 2. BUKA SEMUA THREAD
        if (MAX_COMMENTS > 1) {
            await expandAllThreads(article, sleep);
        }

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

          // ========================================================
          // FILTER 2: CEK TEKS KOMENTAR
          // ========================================================
          if (text && text.length > 0) {
            if (isTextMatching(text, filterHashtags, filterKeywords)) {
                comments.push({
                  account: h3.innerText.trim(),
                  text: text,
                  datetime: time.getAttribute('datetime')
                });
                newInThisLoop++;
            }
            // Jika tidak cocok, komentar diabaikan (tidak masuk ke array `comments`)
          }
        }

        // 4. SCROLL
        if (comments.length < MAX_COMMENTS) {
          const previousScrollTop = commentContainer.scrollTop;
          commentContainer.scrollBy({ top: 1000, behavior: 'smooth' });
          await humanDelay(1000, 1500); 

          if (newInThisLoop === 0 && !clickedLoadMore && commentContainer.scrollTop === previousScrollTop) {
             noNewCommentsCount++;
          } else {
             noNewCommentsCount = 0;
          }
        }
      }

      // Simpan hasil hanya jika ada komentar yang lolos filter
      // (Opsional: Kamu bisa menghapus if ini jika ingin tetap menyimpan postingan meski 0 komentar)
      if (comments.length > 0) {
        results.push({
            id,
            url: `https://www.instagram.com/p/${id}/`,
            username: username,
            likes: likes,
            commentsCount: totalComments,
            scrapedCommentsCount: comments.length,
            postDatetime,
            postCaption,
            mediaUrl: mediaUrl,
            mediaType: mediaType,
            comments
        });
      } else {
        sendProgress(`Skip ${id}: Tidak ada komentar yang cocok.`, 'info');
      }

      // Tutup Overlay
      const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
      if (closeBtn) (closeBtn.closest('div[role="button"]') || closeBtn).click();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
      
      for (let t = 0; t < 10; t++) {
        await sleep(200); 
        if (!document.querySelector('div[role="dialog"]')) break;
      }

      await sleep(1000); 
    }

    return results;
  }
}