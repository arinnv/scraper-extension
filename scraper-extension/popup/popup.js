document.addEventListener('DOMContentLoaded', () => {
  // --- 1. DEKLARASI ELEMEN ---
  const tabConfig = document.getElementById('tab-config');
  const tabResult = document.getElementById('tab-result');
  const contentConfig = document.getElementById('content-config');
  const contentResult = document.getElementById('content-result');
  
  const resultDataContainer = document.getElementById('resultDataContainer');
  const exportButtons = document.getElementById('exportButtons');
  
  // ... elemen form config lainnya ...
  const modeToggle = document.getElementById('modeToggle');
  const modeLabel = document.getElementById('modeLabel');
  const kategoriInput = document.getElementById('kategoriInput');
  const hashtagInput = document.getElementById('hashtagInput');
  const keywordInput = document.getElementById('keywordInput');
  const targetPlatform = document.getElementById('targetPlatform');
  const targetAccount = document.getElementById('targetAccount');
  const kuotaInput = document.getElementById('kuotaInput');
  const btnSave = document.getElementById('btnSave');
  const btnReset = document.getElementById('btnReset');
  const statusText = document.getElementById('statusText');

  let config = { mode: 'finding', categories: [], hashtags: [], keywords: [], targetPlatform: 'ig', targetAccount: '', quota: 300 };
  let currentResults = []; // Menyimpan data di memori popup

  // --- 2. LOGIKA NAVIGASI TAB ---
  tabConfig.addEventListener('click', () => {
    tabConfig.style.borderBottom = '2px solid #38bdf8'; tabConfig.style.color = '#38bdf8';
    tabResult.style.borderBottom = '2px solid transparent'; tabResult.style.color = '#94a3b8';
    contentConfig.style.display = 'block';
    contentResult.style.display = 'none';
  });

  tabResult.addEventListener('click', () => {
    tabResult.style.borderBottom = '2px solid #38bdf8'; tabResult.style.color = '#38bdf8';
    tabConfig.style.borderBottom = '2px solid transparent'; tabConfig.style.color = '#94a3b8';
    contentConfig.style.display = 'none';
    contentResult.style.display = 'block';
    renderResultUI(); // Render ulang saat tab dibuka
  });

  // --- 3. FUNGSI RENDER DATA KE UI ---
  function renderResultUI() {
    if (!currentResults || currentResults.length === 0) {
      resultDataContainer.innerHTML = '<p class="text-xs">Belum ada data.</p>';
      exportButtons.style.display = 'none';
      return;
    }

    exportButtons.style.display = 'flex';
    
    // let html = '';
    // currentResults.forEach((r, i) => {
    //   html += `
    //     <div class="card">
    //       <h4>Post ${i+1} (${r.id})</h4>
    //       <p style="margin-bottom: 6px;">Tanggal: ${r.postDatetime ? new Date(r.postDatetime).toLocaleString() : '-'}</p>
    //       <p style="margin-bottom: 6px;">Caption: ${r.postCaption || '-'}</p>
    //       <p style="font-weight: bold; margin-bottom: 4px;">Komentar (${r.comments.length}):</p>
    //       <div style="max-height: 100px; overflow-y: auto; font-size: 11px; background: #0f172a; padding: 6px; border-radius: 4px;">
    //         ${r.comments.map(c => `<div style="margin-bottom:4px;"><b>@${c.account}</b>: ${c.text}</div>`).join('') || 'Tidak ada komentar'}
    //       </div>
    //     </div>
    //   `;

    // let html = '';
    // currentResults.forEach((r, i) => {
    //   // Tampilkan media pertama jika ada
    //   const mediaHtml = r.media && r.media.length > 0 
    //     ? `<img src="${r.media[0].url}" style="max-width: 100%; max-height: 150px; border-radius: 4px; margin-top: 6px; object-fit: cover;">` 
    //     : '';

    //   html += `
    //     <div class="card">
    //       <h4>Post ${i+1} oleh @${r.username || 'unknown'}</h4>
    //       <p style="margin-bottom: 4px;">Likes: <b>${r.likes || 0}</b> | Total Komentar: <b>${r.commentsCount || 0}</b></p>
    //       <p style="margin-bottom: 6px; font-size: 11px;">Tanggal: ${r.postDatetime ? new Date(r.postDatetime).toLocaleString() : '-'}</p>
    //       ${mediaHtml}
    //       <p style="margin-top: 6px; margin-bottom: 6px; font-style: italic;">"${r.postCaption || '-'}"</p>
          
    //       <p style="font-weight: bold; margin-bottom: 4px; color: #38bdf8;">Data Komentar Terkumpul (${r.comments.length}):</p>
    //       <div style="max-height: 100px; overflow-y: auto; font-size: 11px; background: #0f172a; padding: 6px; border-radius: 4px;">
    //         ${r.comments.map(c => `<div style="margin-bottom:4px;"><b>@${c.account}</b>: ${c.text}</div>`).join('') || 'Tidak ada komentar'}
    //       </div>
    //     </div>
    //   `;

    // });

    // let html = '';
    // currentResults.forEach((r, i) => {

    //   html += `
    //     <div class="card">
    //       <h4>Post ${i+1} oleh @${r.username || 'unknown'}</h4>
    //       <p style="margin-bottom: 4px;">Likes: <b>${r.likes || 0}</b> | Total Komentar: <b>${r.commentsCount || 0}</b></p>
    //       <p style="margin-bottom: 6px; font-size: 11px;">Tanggal: ${r.postDatetime ? new Date(r.postDatetime).toLocaleString() : '-'}</p>
    //       <p style="margin-top: 6px; margin-bottom: 6px; font-style: italic;">"${r.postCaption || '-'}"</p>
          
    //       <p style="font-weight: bold; margin-bottom: 4px; color: #38bdf8;">Data Komentar Terkumpul (${r.comments.length}):</p>
    //       <div style="max-height: 100px; overflow-y: auto; font-size: 11px; background: #0f172a; padding: 6px; border-radius: 4px;">
    //         ${r.comments.map(c => `<div style="margin-bottom:4px;"><b>@${c.account}</b>: ${c.text}</div>`).join('') || 'Tidak ada komentar'}
    //       </div>
    //     </div>
    //   `;
    // });

    let html = '';
    currentResults.forEach((r, i) => {
      // Tampilkan preview jika itu gambar
      let mediaHtml = '';
      if (r.mediaType === 'image' && r.mediaUrl) {
         mediaHtml = `<img src="${r.mediaUrl}" style="max-width: 100%; max-height: 120px; object-fit: cover; border-radius: 4px; margin-top: 4px;">`;
      } else if (r.mediaType === 'video') {
         mediaHtml = `<p style="font-size: 11px; color: #f59e0b; margin-top: 4px;">🎥 Video Post</p>`;
      }

      html += `
        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
            <h4 style="margin: 0;">Post ${i+1} oleh @${r.username || 'unknown'}</h4>
            <button class="btn-open-post" data-url="${r.url}" style="background: #0ea5e9; color: white; border: none; border-radius: 4px; padding: 4px 8px; font-size: 11px; cursor: pointer;">Buka Post ↗</button>
          </div>
          
          <p style="margin-bottom: 4px;">Likes: <b>${r.likes || 0}</b> | Total Komentar: <b>${r.commentsCount || 0}</b></p>
          <p style="margin-bottom: 6px; font-size: 11px;">Tanggal: ${r.postDatetime ? new Date(r.postDatetime).toLocaleString() : '-'}</p>
          
          ${mediaHtml}

          <p style="margin-top: 6px; margin-bottom: 6px; font-style: italic;">"${r.postCaption || '-'}"</p>
          
          <p style="font-weight: bold; margin-bottom: 4px; color: #38bdf8;">Data Komentar Terkumpul (${r.comments.length}):</p>
          <div style="max-height: 100px; overflow-y: auto; font-size: 11px; background: #0f172a; padding: 6px; border-radius: 4px;">
            ${r.comments.map(c => `<div style="margin-bottom:4px;"><b>@${c.account}</b>: ${c.text}</div>`).join('') || 'Tidak ada komentar'}
          </div>
        </div>
      `;
    });
    resultDataContainer.innerHTML = html;

    // Tambahkan event listener untuk semua tombol "Buka Post"
    const openPostBtns = resultDataContainer.querySelectorAll('.btn-open-post');
    openPostBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const url = e.target.getAttribute('data-url');
        if (url) {
          // 1. Dapatkan tab yang sedang aktif
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
              // 2. Ubah URL tab tersebut ke URL postingan
              chrome.tabs.update(tabs[0].id, { url: url }, () => {
                // 3. Tutup popup setelah tab diarahkan
                window.close(); 
              });
            }
          });
        }
      });
    });
  }

  // --- 4. FUNGSI TAG INPUT & CONFIG ---
  function setupTagInput(inputEl, containerId, arrayName) {
    const container = document.getElementById(containerId);
    const renderTags = () => {
      container.innerHTML = '';
      config[arrayName].forEach((val, index) => {
        const tag = document.createElement('div');
        tag.className = 'tag';
        tag.innerHTML = `${val} <span class="tag-close" data-index="${index}">&times;</span>`;
        container.appendChild(tag);
      });
      container.querySelectorAll('.tag-close').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const idx = parseInt(e.target.getAttribute('data-index'));
          config[arrayName].splice(idx, 1);
          renderTags();
        });
      });
    };
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        const val = inputEl.value.trim().replace(/,$/, '');
        if (val && !config[arrayName].includes(val)) {
          config[arrayName].push(val); renderTags(); inputEl.value = '';
        }
      }
    });
    return renderTags;
  }

  const renderKategori = setupTagInput(kategoriInput, 'kategoriTags', 'categories');
  const renderHashtag = setupTagInput(hashtagInput, 'hashtagTags', 'hashtags');
  const renderKeyword = setupTagInput(keywordInput, 'keywordTags', 'keywords');

  modeToggle.addEventListener('change', (e) => {
    config.mode = e.target.checked ? 'finding' : 'monitoring';
    modeLabel.textContent = e.target.checked ? 'Mencari Data Baru (Finding)' : 'Monitoring';
  });

  // --- 5. LISTENER PESAN DARI CONTENT SCRIPT ---
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'SCRAPE_PROGRESS') {
      statusText.textContent = request.message;
      statusText.style.color = request.type === 'error' ? '#ef4444' : (request.type === 'success' ? '#10b981' : '#38bdf8');
    }
    
    if (request.action === 'SCRAPE_DONE') {
      statusText.textContent = `✅ Selesai! ${request.results.length} data diambil.`;
      statusText.style.color = '#10b981';
      btnSave.textContent = 'Simpan & Mulai';
      btnSave.disabled = false;
      
      // Simpan ke memori popup & chrome.storage.local
      currentResults = request.results;
      chrome.storage.local.set({ savedResults: currentResults });
      
      // Otomatis pindah ke tab Hasil setelah selesai
      tabResult.click(); 
    }

    if (request.action === 'SCRAPE_ERROR') {
      statusText.textContent = `❌ Gagal: ${request.error}`;
      statusText.style.color = '#ef4444';
      btnSave.textContent = 'Simpan & Mulai';
      btnSave.disabled = false;
    }
  });

  // --- 6. EVENT SIMPAN & MULAI ---
  btnSave.addEventListener('click', () => {
    if (kategoriInput.value.trim()) { config.categories.push(kategoriInput.value.trim()); kategoriInput.value = ''; renderKategori(); }
    if (hashtagInput.value.trim()) { config.hashtags.push(hashtagInput.value.trim()); hashtagInput.value = ''; renderHashtag(); }
    if (keywordInput.value.trim()) { config.keywords.push(keywordInput.value.trim()); keywordInput.value = ''; renderKeyword(); }

    config.targetPlatform = targetPlatform.value;
    config.targetAccount = targetAccount.value.trim();
    config.quota = kuotaInput.value.trim(); 
    
    chrome.storage.local.set({ scrapeConfig: config }, () => {
      statusText.textContent = 'Config disimpan. Memvalidasi...';
      statusText.style.color = '#38bdf8';
      
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (!activeTab) return;

        const url = activeTab.url || '';
        if (config.targetPlatform === 'ig' && !url.includes('instagram.com')) {
          statusText.textContent = '⚠️ Buka halaman Instagram terlebih dahulu!';
          statusText.style.color = '#ef4444'; return;
        }

        if (config.targetAccount && config.targetPlatform === 'ig') {
          let inputStr = config.targetAccount.replace('@', '').trim();
          if (inputStr.includes('instagram.com/')) inputStr = inputStr.split('instagram.com/')[1].split('/')[0];
          const regex = new RegExp(`^https?:\\/\\/(www\\.)?instagram\\.com\\/${inputStr}\\/?$`, 'i');
          if (!regex.test(url.split('?')[0])) {
            statusText.textContent = `⚠️ Tab bukan profil @${inputStr}.`;
            statusText.style.color = '#ef4444'; return;
          }
        }

        btnSave.textContent = 'Memproses...';
        btnSave.disabled = true;

        chrome.tabs.sendMessage(activeTab.id, { action: 'START_SCRAPE', config: config }, (res) => {
          if (chrome.runtime.lastError) {
            statusText.textContent = '⚠️ Harap refresh halaman Instagram.';
            statusText.style.color = '#ef4444';
            btnSave.textContent = 'Simpan & Mulai'; btnSave.disabled = false;
          }
        });
      });
    });
  });

  // --- 7. EXPORT DATA DARI POPUP ---
  document.getElementById('btnExportJSON').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(currentResults, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'ig-data.json'; a.click();
  });

  document.getElementById('btnExportCSV').addEventListener('click', () => {
    const esc = (v) => v === null || v === undefined ? '' : (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const rows = [];
    currentResults.forEach(r => {
      r.comments.forEach(c => {
        rows.push({ 
          post_id: r.id, 
          username: r.username,
          likes: r.likes,
          total_comments: r.commentsCount,
          tanggal_post: r.postDatetime, 
          caption: r.postCaption, 
          akun_komentar: c.account, 
          teks_komentar: c.text, 
          tanggal_komentar: c.datetime 
        });
      });
    });
    
    const headers = ['post_id', 'tanggal_post', 'caption', 'akun_komentar', 'teks_komentar', 'tanggal_komentar'];
    const csv = [headers.join(','), ...rows.map(row => headers.map(h => esc(row[h])).join(','))].join('\n');
    
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'ig-comments.csv'; a.click();
  });

  // tombol hapus pada tab hasil scraping
  document.getElementById('btnClearResult').addEventListener('click', () => {
    if (confirm('Hapus semua data hasil scraping?')) {
      currentResults = [];
      chrome.storage.local.remove('savedResults', () => {
        renderResultUI();
      });
    }
  });

  // --- 8. LOAD DATA SAAT POPUP DIBUKA ---
  chrome.storage.local.get(['scrapeConfig', 'savedResults'], (result) => {
    if (result.scrapeConfig) {
      config = { ...config, ...result.scrapeConfig };
      modeToggle.checked = config.mode === 'finding';
      modeLabel.textContent = config.mode === 'finding' ? 'Mencari Data Baru (Finding)' : 'Monitoring';
      targetPlatform.value = config.targetPlatform;
      targetAccount.value = config.targetAccount;
      kuotaInput.value = config.quota || 300;
      renderKategori(); renderHashtag(); renderKeyword();
    }
    
    // Jika ada data tersimpan sebelumnya, muat ke UI
    if (result.savedResults && result.savedResults.length > 0) {
      currentResults = result.savedResults;
      renderResultUI();
    }
  });

  btnReset.addEventListener('click', () => {
    chrome.storage.local.remove(['scrapeConfig', 'savedResults'], () => location.reload());
  });
});