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

  // untuk mengecek apakah teks cocok dengan filter Hashtag/Keyword
  function isTextMatching(text, hashtags, keywords) {
    if (!text) return false;
    
    const lowerText = text.toLowerCase();
    
    // Jika kedua filter kosong, otomatis cocok (ambil semua data)
    if ((!hashtags || hashtags.length === 0) && (!keywords || keywords.length === 0)) {
      return true;
    }

    let matchKeyword = false;
    let matchHashtag = false;

    // 1. CEK KEYWORD (Pencarian teks biasa)
    if (keywords && keywords.length > 0) {
      const cleanKeywords = keywords.map(k => k.toLowerCase().trim());
      // Mencari kata kunci persis (bisa di tengah kalimat)
      matchKeyword = cleanKeywords.some(kw => lowerText.includes(kw));
    }

    // 2. CEK HASHTAG (Pencarian ketat, wajib pakai #)
    if (hashtags && hashtags.length > 0) {
      // Bersihkan input user, buang tanda # di awal
      const cleanHashtags = hashtags.map(h => h.replace('#', '').toLowerCase().trim());
      
      matchHashtag = cleanHashtags.some(tag => {
        if (!tag) return false;
        // Regex: Harus ada tanda #, diikuti kata, dan diakhiri spasi/tanda baca
        const regex = new RegExp(`#${tag}(?![a-zA-Z0-9_])`, 'i');
        return regex.test(lowerText);
      });
    }

    // LOGIKA PENENTUAN:
    // Jika user HANYA mengisi Hashtag, maka matchHashtag wajib true (Keyword diabaikan)
    if (hashtags.length > 0 && keywords.length === 0) {
        return matchHashtag;
    }
    
    // Jika user HANYA mengisi Keyword, maka matchKeyword wajib true (Hashtag diabaikan)
    if (keywords.length > 0 && hashtags.length === 0) {
        return matchKeyword;
    }

    // Jika user mengisi KEDUANYA, gunakan logika OR (salah satu cocok)
    return matchKeyword || matchHashtag;
  }

  // ═══════════════════════════════════════════════════════════
  // FUNGSI BANTU: EKSTRAK CAPTION (Mencakup teks & tagar)
  // ═══════════════════════════════════════════════════════════
  // Fungsi untuk mengecek apakah teks cocok dengan filter Hashtag/Keyword
  function extractCaption(article) {
    let caption = '';
    
    // 1. Coba ambil dari h1 (cara standar Instagram)
    const h1 = article.querySelector('h1');
    if (h1 && h1.innerText.trim().length > 0) {
      caption = h1.innerText.trim();
    } 
    
    // 2. Fallback: Jika h1 kosong atau tidak ditemukan, cari di area header
    if (!caption) {
      const header = article.querySelector('header');
      if (header) {
        // Ambil semua tag <a> dan <span> di dalam header (termasuk tagar)
        const textElements = Array.from(header.querySelectorAll('span, a, div'));
        const texts = textElements.map(el => el.innerText.trim()).filter(t => t.length > 0);
        // Gabungkan teks (hindari duplikasi yang disebabkan nested tag)
        caption = [...new Set(texts)].join(' ');
      }
    }

    // 3. Fallback terakhir: Ambil div terpanjang yang berisi teks
    if (!caption) {
      const divs = Array.from(article.querySelectorAll('div'))
        .filter(d => d.innerText && d.innerText.trim().length > 20 && !d.querySelector('time'))
        .sort((a, b) => b.innerText.length - a.innerText.length);
      if (divs.length > 0) {
        caption = divs[0].innerText.trim();
      }
    }

    // if (!caption) {
    //     console.log(`[DEBUG] Peringatan: Caption kosong atau gagal diekstrak!`);
    // }

    return caption;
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

  // Fungsi untuk mengecek apakah anchor (link postingan di beranda) adalah Pinned Post
    function isAnchorPinned(anchor) {
    if (!anchor) return false;
    
    // Naik ke parent pembungkus (grid item) maksimal 3 level
    let container = anchor.parentElement;
    for (let i = 0; i < 3; i++) {
        if (!container) break;
        
        // 1. Cek ikon SVG Pin secara spesifik
        if (container.querySelector('svg[aria-label="Pinned post icon"], svg[aria-label="Ikon postingan disematkan"]')) {
            return true;
        }
        
        // 2. Cek teks spesifik (hanya jika teks itu pendek, biasanya label pin)
        // Kita hindari membaca seluruh innerText container karena bisa memuat caption.
        const titleEl = container.querySelector('title');
        if (titleEl && (titleEl.innerText || '').toLowerCase().includes('pinned')) {
            return true;
        }

        // Cek teks visual di overlay/beranda (hanya jika elemennya kecil)
        const ariaLabels = Array.from(container.querySelectorAll('[aria-label]'));
        for (const el of ariaLabels) {
            if ((el.getAttribute('aria-label') || '').toLowerCase().includes('pinned')) {
                return true;
            }
        }

        container = container.parentElement;
    }
    return false;
  }

  // ═══════════════════════════════════════════════════════════
  // FUNGSI BANTU: PARSING TANGGAL & RENTANG WAKTU
  // ═══════════════════════════════════════════════════════════
  function parseCustomDate(dateStr) {
    if (!dateStr) return null;
    // Pisahkan tanggal dan waktu (Contoh: "01-12-2026 08:00")
    const parts = dateStr.trim().split(' ');
    if (parts.length !== 2) return null;
    
    const [datePart, timePart] = parts;
    const [day, month, year] = datePart.split('-');
    const [hour, minute] = timePart.split(':');
    
    // Buat objek Date (Bulan di JS dimulai dari 0)
    const dateObj = new Date(year, month - 1, day, hour, minute);
    return isNaN(dateObj.getTime()) ? null : dateObj;
  }

  function isDateInRange(dateStr, startDateStr, endDateStr) {
    if (!dateStr) return false;
    
    const targetDate = new Date(dateStr); // ISO format dari Instagram
    const startDate = parseCustomDate(startDateStr);
    const endDate = parseCustomDate(endDateStr);

    // Jika mulai dari kosong (harusnya tidak terjadi karena validasi UI), loloskan
    if (!startDate) return true; 

    if (targetDate < startDate) return false;
    if (endDate && targetDate > endDate) return false;

    return true;
  }

  //   // Fungsi untuk mengecek apakah postingan di-pin (Mencari di seluruh Dialog)
  // function isPinnedPost(dialog) {
  //   if (!dialog) return false;

  //   // 1. Cek via aria-label (cara standar)
  //   if (dialog.querySelector('svg[aria-label="Pinned post icon"]')) return true;
    
  //   // 2. Cek via teks "Pinned" atau "Disematkan"
  //   // Gunakan (dialog.innerText || "") untuk mencegah error undefined
  //   const dialogText = (dialog.innerText || '').toLowerCase();
  //   if (dialogText.includes('pinned') || dialogText.includes('disematkan')) {
  //       return true;
  //   }
    
  //   // 3. Cek via title di dalam svg
  //   const svgs = Array.from(dialog.querySelectorAll('svg'));
  //   for (const svg of svgs) {
  //       const title = svg.querySelector('title');
  //       // Gunakan (title.innerText || "") untuk mencegah error undefined
  //       if (title && (title.innerText || '').toLowerCase().includes('pinned')) {
  //           return true;
  //       }
  //   }
    
  //   return false;
  // }

  // ═══════════════════════════════════════════════════════════
  // LOGIKA UTAMA SCRAPING
  // ═══════════════════════════════════════════════════════════
  async function executeScrapingLogic(config, sendProgress) {
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const humanDelay = (min = 800, max = 1200) => sleep(Math.floor(Math.random() * (max - min + 1) + min));
    
    let MAX_POSTS = parseInt(config.quota, 10);
    if (isNaN(MAX_POSTS) || MAX_POSTS < 1) MAX_POSTS = 2;
    
    const MAX_COMMENTS = parseInt(config.maxComments, 10) || 1; 
    const filterHashtags = config.hashtags || [];
    const filterKeywords = config.keywords || [];

    sendProgress(`Mencari maksimal ${MAX_POSTS} link postingan...`);
    
    // AUTO SCROLL PROFIL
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
    let hasFoundValidDate = false;

    for (let i = 0; i < idArray.length; i++) {
      const id = idArray[i];
      sendProgress(`Memproses ${i + 1}/${idArray.length} (${id})...`);

      let anchor = document.querySelector(`a[href*="/p/${id}/"], a[href*="/reel/${id}/"]`);
      if (!anchor) continue;

      // TAMBAHKAN INI: Cek status Pin SEBELUM membuka overlay
      const isPinned = isAnchorPinned(anchor);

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
      // await sleep(2000); 

      const article = dialog.querySelector('article');
      const postCaption = extractCaption(article);
      // Cetak log apapun yang terjadi pada Caption
      // console.log(`[DEBUG] Caption Post ${id}: "${postCaption.substring(0, 100)}..."`);

      // TAMBAHKAN INI UNTUK MENGAMBIL MEDIA
      const { mediaUrl, mediaType } = extractMedia(article);

      // ========================================================
      // FILTER 1: CEK CAPTION POSTINGAN UTAMA
      // ========================================================
      const shouldCheckMainPost = !config.ignoreMain; // Jika checkbox dicentang, skip pengecekan caption

      if (shouldCheckMainPost) {
        const isCaptionMatch = isTextMatching(postCaption, filterHashtags, filterKeywords);
        // console.log(`[DEBUG] Lolos Filter Caption?`, isCaptionMatch);

        if (!isCaptionMatch) {
          sendProgress(`Skip ${id}: Caption tidak cocok.`, 'info');
          
          const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
          if (closeBtn) (closeBtn.closest('div[role="button"]') || closeBtn).click();
          else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
          
          await sleep(1000);
          continue; 
        }
      }


      // Jika lolos filter caption, baru ambil data lengkap
      const { likes, totalComments } = await hoverAndReadMeta(anchor); // Hover dilakukan setelah validasi agar hemat waktu
      const username = extractUsername(article);
      
      const mainTime = article.querySelector('time[datetime]');
      const postDatetime = mainTime ? mainTime.getAttribute('datetime') : null;

      // ========================================================
      // FILTER TANGGAL (HUKUM TERTINGGI + TOLERANCE BUFFER)
      // ========================================================
      if (postDatetime) {
        if (!isDateInRange(postDatetime, config.dateFrom, config.dateTo)) {
          
          sendProgress(`Skip ${id}: Tanggal di luar rentang. Pinned: ${isPinned}`, 'info');
          
          // Tutup Overlay
          const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
          if (closeBtn) (closeBtn.closest('div[role="button"]') || closeBtn).click();
          else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
          await sleep(1000);

          // LOGIKA TOLERANSI & EARLY TERMINATION
          if (hasFoundValidDate) {
            // KUNCI PERBAIKAN: Jika sudah masuk zona valid, apapun status isPinned-nya, 
            // kita HENTIKAN proses. Jangan buang waktu 11 detik lagi!
            sendProgress(`Mencapai batas tanggal. Menghentikan scraping.`, 'success');
            break; 
          } else {
            // Jika BELUM masuk zona valid, ini kemungkinan postingan nyasar di atas.
            if (!isPinned) {
                sendProgress(`Melewati postingan di luar rentang (Zona Atas).`, 'info');
                continue; 
            } else {
                continue; // Skip jika memang Pinned Post asli
            }
          }
        } else {
            hasFoundValidDate = true; // Tandai sudah masuk zona valid
        }
      }

      // ========================================================
      // OPTIMASI 1: SKIP POSTINGAN 0 KOMENTAR (Hemat 6-7 detik)
      // ========================================================
      if (!totalComments || totalComments === '0' || totalComments === '0 Comments') {
          results.push({
              id, url: `https://www.instagram.com/p/${id}/`, username, likes, 
              commentsCount: "0", scrapedCommentsCount: 0, postDatetime, postCaption, 
              mediaUrl, mediaType, comments: []
          });
          sendProgress(`Skip Komentar ${id}: 0 Komentar.`, 'info');
          
          const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
          if (closeBtn) (closeBtn.closest('div[role="button"]') || closeBtn).click();
          else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
          await sleep(1000);
          continue; // Langsung lanjut ke postingan berikutnya
      }

      // ========================================================
      // JIKA "ABAIKAN KOMENTAR" DICENTANG
      // ========================================================
      if (config.ignoreComments) {
          // Langsung simpan tanpa perlu scroll/ambil komentar
          results.push({
              id,
              url: `https://www.instagram.com/p/${id}/`,
              username: username,
              likes: likes,
              commentsCount: totalComments,
              scrapedCommentsCount: 0,
              postDatetime,
              postCaption,
              mediaUrl: mediaUrl,
              mediaType: mediaType,
              comments: [] // Kosongkan array komentar
          });
          sendProgress(`Skip Komentar ${id}: Disimpan (Caption saja).`, 'info');
          
          // Tutup overlay dan lanjut
          const closeBtn = dialog.querySelector('svg[aria-label*="Close"], svg[aria-label*="Tutup"]');
          if (closeBtn) (closeBtn.closest('div[role="button"]') || closeBtn).click();
          else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
          
          await sleep(1000);
          continue; // Langsung ke postingan berikutnya
      }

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
          const shouldCheckComments = !config.ignoreComments; // Jika checkbox dicentang, ambil semua komentar
          const commentDateTime = time.getAttribute('datetime');

          if (text && text.length > 0) {
            // Cek apakah tanggal komentar masuk rentang
            if (!isDateInRange(commentDateTime, config.dateFrom, config.dateTo)) {
                continue; // Skip komentar ini jika di luar rentang
            }

            let isMatch = true;
            if (shouldCheckComments) {
                isMatch = isTextMatching(text, filterHashtags, filterKeywords);
            }

            // // --- TAMBAHKAN LOG INI ---
            // console.log(`[DEBUG] Teks Komentar:`, text);
            // console.log(`[DEBUG] Lolos Filter Komentar?`, isMatch);
            // // --------------------------

            if (isMatch) {
                comments.push({
                  account: h3.innerText.trim(),
                  text: text,
                  datetime: time.getAttribute('datetime')
                });
                newInThisLoop++;
            }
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

      // logika penyimpanan data
      let shouldSave = false;

      if (config.ignoreMain) {
          // Jika Caption diabaikan, WAJIB ada minimal 1 komentar yang cocok
          if (comments.length > 0) {
              shouldSave = true;
          } else {
              sendProgress(`Skip ${id}: 0 komentar cocok (mode abaikan caption).`, 'info');
          }
      } else {
          // Jika Caption dicek (normal atau abaikan komentar), 
          // simpan jika lolos caption (yang berarti sudah pasti sampai di sini)
          // Catatan: jika ignoreComments aktif, comments.length pasti 0, tapi tetap disimpan
          shouldSave = true; 
      }

      if (shouldSave){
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
            comments: comments // Ini boleh array kosong jika tidak ada yang cocok
        });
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