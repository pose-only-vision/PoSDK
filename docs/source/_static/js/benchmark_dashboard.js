const wbFailedScripts = new WeakSet();
const wbLoadedScripts = new WeakSet();
document.addEventListener('error', event => {
  const target = event.target;
  if (target && target.tagName === 'SCRIPT' && (target.src || '').includes('kitti_workbench.js')) {
    wbFailedScripts.add(target);
  }
}, true);
document.addEventListener('load', event => {
  const target = event.target;
  if (target && target.tagName === 'SCRIPT' && (target.src || '').includes('kitti_workbench.js')) {
    wbLoadedScripts.add(target);
  }
}, true);

document.addEventListener('DOMContentLoaded', () => {
  const dashboard = document.querySelector('.benchmark-dashboard');
  if (!dashboard) return;
  document.body.classList.add('benchmark-page');
  const activeTab = dashboard.querySelector('[data-bench-dataset][aria-pressed="true"]')
    || dashboard.querySelector('[data-bench-dataset]');
  let dataset = activeTab ? activeTab.dataset.benchDataset : 'onedsfm';
  const search = dashboard.querySelector('.bench-search');
  const scope = dashboard.querySelector('.bench-scope');
  const scopeControl = scope ? scope.closest('label') : null;
  const videoGroups = new Map();
  let closePcaPreview = () => {};
  let wbCancelDrag = () => {};
  let syncV220VisibleClouds = () => {};
  const splitState = new Map();
  const calibState = new Map();
  function applySubFilters(section) {
    const ds = section.dataset.dataset;
    const activeSplit = splitState.get(ds) || 'all';
    const activeCalib = calibState.get(ds) || 'all';
    section.querySelectorAll('[data-bench-split]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.benchSplit === activeSplit));
    });
    section.querySelectorAll('.bench-split-panel[data-split]').forEach(panel => {
      panel.hidden = activeSplit !== 'all' && panel.dataset.split !== activeSplit;
    });
    section.querySelectorAll('[data-bench-calib]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.benchCalib === activeCalib));
    });
    section.querySelectorAll('.bench-calib-group[data-calibration]').forEach(grp => {
      grp.hidden = activeCalib !== 'all' && grp.dataset.calibration !== activeCalib;
    });
  }
  const isV220 = dashboard.classList.contains('benchmark-v220');
  const isZhDash = ((dashboard.dataset.lang || document.documentElement.lang || 'zh').toLowerCase().startsWith('zh'));
  const searchStatus = dashboard.querySelector('.v220-search-status');
  const escHtml = val => String(val ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function renderV220SearchStatus(rawQuery, matchByDs, totalScenes) {
    if (!searchStatus) return;
    if (!rawQuery) {
      searchStatus.hidden = true;
      searchStatus.classList.remove('is-empty');
      searchStatus.innerHTML = '';
      return;
    }
    searchStatus.hidden = false;
    searchStatus.classList.toggle('is-empty', totalScenes === 0);
    const chipsHtml = matchByDs.map(item =>
      `<button type="button" class="v220-search-ds-chip" data-search-jump-ds="${escHtml(item.ds)}">${escHtml(item.title)} (${item.count})</button>`
    ).join('');
    const summaryText = totalScenes > 0
      ? (isZhDash
          ? `跨库检索 “${escHtml(rawQuery)}”：共匹配 ${totalScenes} 个场景（分布于 ${matchByDs.length} 个数据集）`
          : `Search “${escHtml(rawQuery)}”: ${totalScenes} matching scene${totalScenes === 1 ? '' : 's'} across ${matchByDs.length} suite${matchByDs.length === 1 ? '' : 's'}`)
      : (isZhDash
          ? `未找到包含 “${escHtml(rawQuery)}” 的场景，请尝试更换关键词（如 courtyard / Seq08 / Herz / spilled）`
          : `No scenes matched “${escHtml(rawQuery)}”. Try another keyword (e.g., courtyard / Seq08 / Herz / spilled).`);
    const clearLabel = isZhDash ? '清除检索' : 'Clear';
    searchStatus.innerHTML =
      `<div class="v220-search-status-info"><span>${summaryText}</span>` +
      (chipsHtml ? `<span class="v220-search-ds-chips">${chipsHtml}</span>` : '') +
      `</div>` +
      `<button type="button" class="v220-search-clear-btn" data-search-clear>${clearLabel}</button>`;
    searchStatus.querySelector('[data-search-clear]')?.addEventListener('click', () => {
      if (search) search.value = '';
      update();
      search?.focus();
    });
    searchStatus.querySelectorAll('[data-search-jump-ds]').forEach(chip => {
      chip.addEventListener('click', () => {
        const targetDs = chip.dataset.searchJumpDs || '';
        if (!targetDs) return;
        dataset = targetDs;
        update();
        document.getElementById(`bench-dataset-${targetDs}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  function update() {
    closePcaPreview();
    if (dataset !== 'kitti') wbCancelDrag();
    if (scopeControl) scopeControl.hidden = dataset === 'onedsfm' || scope.options.length <= 1;
    const rawQuery = search ? search.value.trim() : '';
    const query = rawQuery.toLowerCase();
    const globalV220Search = isV220 && query !== '';
    const matchByDs = [];
    let totalMatchedScenes = 0;

    dashboard.querySelectorAll('.bench-dataset').forEach(section => {
      const dsKey = section.dataset.dataset || '';
      applySubFilters(section);
      let sectionMatches = 0;
      const sceneNodes = section.querySelectorAll('.bench-scene, .bench-native-run, tr[data-scene]');
      sceneNodes.forEach(scene => {
        const sc = (scene.dataset.scene || '').toLowerCase();
        const scLabel = (scene.dataset.sceneLabel || '').toLowerCase();
        const fullKey = `${dsKey.toLowerCase()}/${sc}`;
        const matched = query === '' || sc.includes(query) || scLabel.includes(query) || fullKey.includes(query);
        scene.hidden = !matched;
        if (matched) sectionMatches += 1;
      });

      if (globalV220Search) {
        if (dsKey === 'overview') {
          section.hidden = true;
        } else {
          section.hidden = sectionMatches === 0;
          if (sectionMatches > 0) {
            totalMatchedScenes += sectionMatches;
            const tabBtn = dashboard.querySelector(`[data-bench-dataset="${dsKey}"]`);
            const titleNode = section.querySelector('.v220-ds-header h3');
            const dsTitle = titleNode ? titleNode.textContent.trim() : (tabBtn ? tabBtn.textContent.trim() : dsKey);
            matchByDs.push({ ds: dsKey, title: dsTitle, count: sectionMatches });
          }
        }
        const hideOverviewExtras = dataset === 'overview';
        section.querySelectorAll('.v220-ds-summary-box, .kitti-wb-card, .bench-method-note').forEach(el => {
          el.hidden = hideOverviewExtras && dsKey !== dataset;
        });
      } else {
        section.hidden = dsKey !== dataset;
        if (isV220) {
          section.querySelectorAll('.v220-ds-summary-box, .kitti-wb-card, .bench-method-note').forEach(el => {
            el.hidden = false;
          });
        }
      }

      section.querySelectorAll('details').forEach(det => {
        const scenes = det.querySelectorAll('.bench-scene, .bench-native-run, tr[data-scene]');
        if (!scenes.length) return;
        if (query === '') {
          if (det.dataset.presearchOpen !== undefined) {
            det.open = det.dataset.presearchOpen === '1';
            delete det.dataset.presearchOpen;
          }
          return;
        }
        if (det.dataset.presearchOpen === undefined) {
          det.dataset.presearchOpen = det.open ? '1' : '0';
        }
        det.open = Array.from(scenes).some(el => !el.hidden);
      });
    });

    if (isV220) renderV220SearchStatus(rawQuery, matchByDs, totalMatchedScenes);

    dashboard.querySelectorAll('[data-bench-dataset]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.benchDataset === dataset));
    });
    const selected = scope ? scope.value : 'own';
    dashboard.querySelectorAll('[data-metric-scope]').forEach(chart => {
      chart.hidden = chart.dataset.metricScope !== selected;
    });
    dashboard.querySelectorAll('tr[data-own-r]').forEach(row => {
      row.querySelector('.bench-metric-r').textContent = row.getAttribute(`data-${selected}-r`);
      row.querySelector('.bench-metric-c').textContent = row.getAttribute(`data-${selected}-c`);
      const countCell = row.querySelector('.bench-metric-n');
      if (countCell) countCell.textContent = row.getAttribute(`data-${selected}-n`);
    });
    dashboard.querySelectorAll('img[data-chart]').forEach(img => {
      const folder = img.dataset.chartFolder || 'benchmark_v2';
      const chartScope = img.dataset.chartScope || selected;
      img.src = `../_static/${folder}/${img.dataset.chartDataset}_${img.dataset.chart}_${chartScope}.svg`;
    });
    dashboard.querySelectorAll('source[data-chart-source]').forEach(source => {
      const folder = source.dataset.chartFolder || 'benchmark_v2';
      const chartScope = source.dataset.chartScope || selected;
      source.srcset = `../_static/${folder}/${source.dataset.chartDataset}_${source.dataset.chartSource}_${chartScope}_dark.svg`;
    });
    videoGroups.forEach((stop, group) => {
      if (group.closest('.bench-dataset').hidden || group.closest('.bench-scene').hidden) stop();
    });
    syncV220VisibleClouds();
  }
  dashboard.querySelectorAll('[data-bench-dataset]').forEach(button => {
    button.addEventListener('click', () => {
      dataset = button.dataset.benchDataset;
      if (isV220 && search && search.value.trim() !== '' && (dataset === 'overview' || dataset === 'shared_sift_eth3d25')) {
        search.value = '';
      }
      update();
    });
  });
  dashboard.querySelectorAll('[data-bench-split]').forEach(button => {
    button.addEventListener('click', () => {
      const sec = button.closest('.bench-dataset');
      if (!sec) return;
      splitState.set(sec.dataset.dataset, button.dataset.benchSplit || 'all');
      update();
    });
  });
  dashboard.querySelectorAll('[data-bench-calib]').forEach(button => {
    button.addEventListener('click', () => {
      const sec = button.closest('.bench-dataset');
      if (!sec) return;
      calibState.set(sec.dataset.dataset, button.dataset.benchCalib || 'all');
      update();
    });
  });
  if (search) search.addEventListener('input', update);
  if (scope) scope.addEventListener('change', update);
  function revealTarget(hash) {
    let id;
    try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
    const target = document.getElementById(id);
    if (!target || !dashboard.contains(target)) return;
    const section = target.closest('.bench-dataset');
    if (section) {
      dataset = section.dataset.dataset;
      const splitPanel = target.closest('.bench-split-panel[data-split]');
      if (splitPanel) splitState.set(dataset, 'all');
      const calibGroup = target.closest('.bench-calib-group[data-calibration]');
      if (calibGroup) calibState.set(dataset, 'all');
    }
    if (search) search.value = '';
    update();
    // Deep links must reveal both the cohort and the nested run details.
    for (let parent = target; parent; parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    target.scrollIntoView({ block: 'start' });
  }
  dashboard.querySelectorAll('a[data-bench-target]').forEach(link => {
    link.addEventListener('click', () => revealTarget(link.hash));
  });
  window.addEventListener('hashchange', () => revealTarget(window.location.hash));
  const pcaOverlay = dashboard.querySelector('.bench-pca-overlay');
  if (pcaOverlay) {
    const images = Array.from(pcaOverlay.querySelectorAll('.bench-pca-image'));
    const title = pcaOverlay.querySelector('#benchmark-pca-title');
    const state = pcaOverlay.querySelector('.bench-pca-state');
    let timer = 0;
    let dismissTimer = 0;
    let fadeTimer = 0;
    let active = null;
    let displayed = null;
    let loading = null;
    let shownSource = '';
    let generation = 0;
    function close() {
      window.clearTimeout(timer);
      window.clearTimeout(dismissTimer);
      window.clearTimeout(fadeTimer);
      timer = 0;
      generation += 1;
      if (active) active.setAttribute('aria-expanded', 'false');
      active = null;
      displayed = null;
      loading = null;
      shownSource = '';
      pcaOverlay.hidden = true;
      images.forEach(image => {
        image.onload = null;
        image.onerror = null;
        image.hidden = true;
        image.classList.remove('is-visible');
        image.removeAttribute('src');
      });
    }
    function show(trigger) {
      window.clearTimeout(timer);
      window.clearTimeout(dismissTimer);
      if (document.hidden || trigger.closest('.bench-dataset').hidden) { close(); return; }
      if (active === trigger && (loading === trigger || shownSource === trigger.dataset.pcaFull)) return;
      window.clearTimeout(fadeTimer);
      if (active) active.setAttribute('aria-expanded', 'false');
      active = trigger;
      loading = trigger;
      const current = ++generation;
      const image = images.find(candidate => candidate !== displayed);
      image.onload = null;
      image.onerror = null;
      image.classList.remove('is-visible');
      image.alt = trigger.dataset.pcaTitle;
      image.hidden = true;
      state.textContent = pcaOverlay.dataset.loading;
      state.hidden = displayed !== null;
      if (!displayed) title.textContent = trigger.dataset.pcaTitle;
      image.onload = () => {
        if (current !== generation) return;
        loading = null;
        const outgoing = displayed;
        image.hidden = false;
        // Commit opacity:0 before fading in, including cached image loads.
        void image.offsetWidth;
        image.classList.add('is-visible');
        if (outgoing) outgoing.classList.remove('is-visible');
        displayed = image;
        shownSource = trigger.dataset.pcaFull;
        title.textContent = trigger.dataset.pcaTitle;
        state.hidden = true;
        fadeTimer = window.setTimeout(() => {
          if (current === generation && outgoing) outgoing.hidden = true;
        }, 220);
      };
      image.onerror = () => {
        if (current !== generation) return;
        loading = null;
        state.textContent = pcaOverlay.dataset.error;
        state.hidden = false;
      };
      image.src = trigger.dataset.pcaFull;
      trigger.setAttribute('aria-expanded', 'true');
      pcaOverlay.hidden = false;
    }
    function schedule(trigger) {
      window.clearTimeout(dismissTimer);
      if (!pcaOverlay.hidden) { show(trigger); return; }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => show(trigger), 500);
    }
    function leave() {
      window.clearTimeout(timer);
      window.clearTimeout(dismissTimer);
      // Bridge the short gap between thumbnails without hiding the window.
      if (pcaOverlay.hidden) close();
      else dismissTimer = window.setTimeout(close, 150);
    }
    dashboard.querySelectorAll('.current-cloud-preview').forEach(trigger => {
      trigger.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch') schedule(trigger);
      });
      trigger.addEventListener('pointerleave', leave);
      trigger.addEventListener('pointercancel', close);
      trigger.addEventListener('focus', () => schedule(trigger));
      trigger.addEventListener('blur', leave);
      // Clicking or pressing Enter supports touch and keyboard users in-place.
      trigger.addEventListener('click', event => { event.preventDefault(); show(trigger); });
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    document.addEventListener('pointerdown', event => {
      if (active && !active.contains(event.target)) close();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });
    dashboard.addEventListener('toggle', close, true);
    window.addEventListener('scroll', close, { passive: true });
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    closePcaPreview = close;
  }
  dashboard.querySelectorAll('.current-videos').forEach(group => {
    const videos = Array.from(group.querySelectorAll('video'));
    const play = group.querySelector('[data-video-play]');
    const pause = group.querySelector('[data-video-pause]');
    const speed = group.querySelector('.bench-video-speed');
    const speedValue = group.querySelector('.bench-video-speed-value');
    const status = group.querySelector('.bench-video-status');
    let action = 0;
    let leader = videos[0];
    let playing = false;
    let manualPause = false;
    let visible = false;
    let frame = 0;
    let lastCheck = 0;
    const expectedPlay = new WeakSet();
    const expectedPause = new WeakSet();
    const expectedSeek = new WeakMap();
    const loading = new WeakMap();
    function hidden() {
      return document.hidden || group.closest('.bench-dataset').hidden || group.closest('.bench-scene').hidden;
    }
    function pauseVideo(video) {
      if (!video.paused) {
        expectedPause.add(video);
        video.pause();
      }
    }
    function seekVideo(video, time) {
      const target = Math.max(0, Math.min(time, Number.isFinite(video.duration) ? video.duration : time));
      if (video.readyState >= 1 && Math.abs(video.currentTime - target) > .04) {
        expectedSeek.set(video, target);
        video.currentTime = target;
      }
    }
    function syncTime(source) {
      videos.forEach(video => { if (video !== source) seekVideo(video, source.currentTime); });
    }
    function setSpeed(rate = Number(speed.value)) {
      rate = Math.max(.25, Math.min(2, rate));
      speed.value = String(rate);
      speedValue.textContent = `${Number(speed.value)}×`;
      speed.setAttribute('aria-valuetext', speedValue.textContent);
      videos.forEach(video => { if (video.playbackRate !== Number(speed.value)) video.playbackRate = Number(speed.value); });
    }
    function tick(now) {
      if (!playing) return;
      if (now - lastCheck >= 250) {
        if (hidden()) { stop(); return; }
        videos.forEach(video => {
          if (video !== leader && !video.seeking && Math.abs(video.currentTime - leader.currentTime) > .12) seekVideo(video, leader.currentTime);
        });
        lastCheck = now;
      }
      frame = requestAnimationFrame(tick);
    }
    function ready(video) {
      if (video.readyState >= 1) return Promise.resolve();
      if (loading.has(video)) return loading.get(video);
      const pending = new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(new Error('Video metadata timeout')), 15000);
        function finish(error) {
          clearTimeout(timer);
          video.removeEventListener('loadedmetadata', loaded);
          video.removeEventListener('error', failed);
          loading.delete(video);
          error ? reject(error) : resolve();
        }
        const loaded = () => finish();
        const failed = () => finish(new Error('Video load failed'));
        video.addEventListener('loadedmetadata', loaded, { once: true });
        video.addEventListener('error', failed, { once: true });
        if (video.networkState !== 2) video.load();
      });
      loading.set(video, pending);
      return pending;
    }
    async function start(source = leader) {
      if (hidden()) return;
      const current = ++action;
      leader = source;
      playing = true;
      play.disabled = true;
      status.textContent = '';
      try {
        videoGroups.forEach((stop, other) => {
          if (other !== group) stop();
        });
        await Promise.all(videos.map(ready));
        if (current !== action || hidden()) return;
        const time = leader.ended ? 0 : leader.currentTime;
        videos.forEach(video => seekVideo(video, time));
        setSpeed();
        await Promise.all(videos.map(video => {
          if (video.paused) expectedPlay.add(video);
          return video.play();
        }));
        if (current !== action) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
      } catch (error) {
        if (current !== action) return;
        stop();
        if (error.name !== 'AbortError') status.textContent = status.dataset.errorText;
      } finally {
        if (current === action) play.disabled = false;
      }
    }
    function stop() {
      ++action;
      playing = false;
      cancelAnimationFrame(frame);
      play.disabled = false;
      videos.forEach(pauseVideo);
      if (hidden() || !visible) videos.forEach(video => { video.controls = false; });
    }
    function userPlay(source = leader) {
      manualPause = false;
      start(source);
    }
    function userPause() {
      manualPause = true;
      stop();
    }
    videoGroups.set(group, stop);
    play.addEventListener('click', () => userPlay());
    pause.addEventListener('click', userPause);
    speed.addEventListener('input', () => setSpeed());
    speed.addEventListener('change', () => setSpeed());
    videos.forEach(video => {
      video.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch') video.controls = true;
      });
      video.addEventListener('pointerleave', event => {
        if (event.pointerType !== 'touch' && !video.matches(':focus-visible')) video.controls = false;
      });
      video.addEventListener('focus', () => {
        if (video.matches(':focus-visible')) video.controls = true;
      });
      video.addEventListener('blur', () => {
        if (!video.matches(':hover')) video.controls = false;
      });
      video.addEventListener('keydown', () => {
        video.controls = true;
      });
      video.addEventListener('pointerdown', event => {
        if (event.pointerType === 'touch') video.controls = true;
      });
      video.addEventListener('play', () => {
        if (!expectedPlay.delete(video)) userPlay(video);
      });
      video.addEventListener('pause', () => {
        if (!expectedPause.delete(video)) userPause();
      });
      video.addEventListener('seeking', () => {
        const target = expectedSeek.get(video);
        if (target !== undefined && Math.abs(video.currentTime - target) < .15) return;
        // Native loop seeks also align every other player to the new cycle.
        leader = video;
        syncTime(video);
      });
      video.addEventListener('seeked', () => expectedSeek.delete(video));
      video.addEventListener('ratechange', () => {
        if (video.playbackRate !== Number(speed.value)) setSpeed(video.playbackRate);
      });
    });
    document.addEventListener('pointerdown', event => {
      videos.forEach(video => {
        if (event.target !== video && !video.contains(event.target) &&
            (event.pointerType === 'touch' || !video.matches(':hover'))) video.controls = false;
      });
    });
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        visible = entries[0].isIntersecting;
        if (!visible) stop();
        else if (!manualPause && !playing && !hidden()) start();
      }, { threshold: .15 });
      observer.observe(group.querySelector('.current-video-grid'));
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
      else if (visible && !manualPause && !playing && !hidden()) start();
    });
    setSpeed();
  });
  function initKittiWorkbench(root) {
    root.querySelectorAll('.kitti-wb-card').forEach(wbRoot => {
    const wbVar = wbRoot.dataset.wbVar || 'KITTI_WORKBENCH_DATA';
    const getWbData = () => window[wbVar];
    const isZh = (wbRoot.dataset.lang || document.documentElement.lang || 'zh').toLowerCase().startsWith('zh');
    const L = isZh ? {
      waitScene: '等待含位姿轨迹的 KITTI 场景数据…',
      zeroSchemes: '0 方案',
      methodsUnit: '方法',
      viewsUnit: '视角',
      visibleFmt: (v, t) => `已绘 ${v} / ${t} 方案`,
      gtSub: tv => `${tv}v · GT 真值参考基准`,
      predSub: (tv, p, r) => `${tv}v · C_med ${p}${r ? ` · R_med ${r}` : ''}`,
      waitPlot: '正在加载 KITTI 逐帧位姿轨迹数据…',
      waitReadout: '加载完成后，此处将实时显示当前采样帧各方案的位置误差、旋转误差与步长尺度比。',
      waitFoot: '等待位姿轨迹数据…',
      cursorFmt: (i, n, vid) => `采样 #${i}/${n} · View ${vid}`,
      precFmt: (vid, ref) => `View ${vid} · 对齐基准：${ref}`,
      modeRansac: ' · 鲁棒内点 Sim(3) 对齐',
      modeL2: ' · 全局 L2 Sim(3) 对齐',
      modeFallback: ' · Sim(3) 同视角对齐',
      refSys: '参考系',
      unregistered: '未注册',
      cursorLabel: '游标 View',
      refCoord: '参考坐标',
      coordLabel: '坐标',
      posErrTitle: ref => `① 逐视角位置误差 ||C_pred - C_ref|| (相对 ${ref})`,
      rotErrTitle: '② 逐视角 SO(3) 旋转误差 θ_R (°)',
      scaleTitle: '③ 局部步长尺度比 s_local(v) = ||ΔC_est|| / ||ΔC_gt|| (理想 = 1.00×)',
      stepTitle: '③ 相邻采样视角相机步长 ||C(v) - C(v-1)|| (m)',
      toggleTitle: '勾选/取消绘制该条轨迹',
      colorTitle: '自定义曲线颜色',
      gtPosZero: '位置差：<strong>0 (GT 基准)</strong>',
      gtRotZero: '旋转差：<strong>0°</strong>',
      posCell: (pd, med) => `位置：<strong>${pd}</strong> <span class="sub-muted">(med ${med})</span>`,
      rotCell: (rd, med) => `旋转：<strong>${rd}</strong> <span class="sub-muted">(med ${med})</span>`,
      readoutHdr: (vid, n) => `<strong>当前帧 View <code>${vid}</code> 各方案实时精度对比</strong><span class="sub-muted">共 ${n} 方案</span>`,
      loadError: '未能加载 KITTI 逐帧工作台数据（kitti_workbench.js）。'
    } : {
      waitScene: 'Waiting for KITTI trajectory scenes…',
      zeroSchemes: '0 visible',
      methodsUnit: 'methods',
      viewsUnit: 'samples',
      visibleFmt: (v, t) => `${v} / ${t} visible`,
      gtSub: tv => `${tv}v · GT Reference`,
      predSub: (tv, p, r) => `${tv}v · C_med ${p}${r ? ` · R_med ${r}` : ''}`,
      waitPlot: 'Loading KITTI per-frame trajectory data…',
      waitReadout: 'Per-frame position error, SO(3) rotation error, and step-scale metrics will appear here.',
      waitFoot: 'Waiting for trajectory data…',
      cursorFmt: (i, n, vid) => `Sample #${i}/${n} · View ${vid}`,
      precFmt: (vid, ref) => `View ${vid} · Ref: ${ref}`,
      modeRansac: ' · RANSAC Sim(3)',
      modeL2: ' · Global L2 Sim(3)',
      modeFallback: ' · Sim(3) Aligned',
      refSys: 'Ref',
      unregistered: 'unregistered',
      cursorLabel: 'Cursor View',
      refCoord: 'Ref',
      coordLabel: 'Coord',
      posErrTitle: ref => `① Per-View Position Error ||C_pred - C_ref|| (vs ${ref})`,
      rotErrTitle: '② Per-View SO(3) Rotation Error θ_R (°)',
      scaleTitle: '③ Local Step Scale Ratio s_local(v) = ||ΔC_est|| / ||ΔC_gt|| (Ideal = 1.00×)',
      stepTitle: '③ Adjacent Sample Camera Step ||C(v) - C(v-1)|| (m)',
      toggleTitle: 'Toggle trajectory visibility',
      colorTitle: 'Customize curve color',
      gtPosZero: 'Pos err: <strong>0 (GT ref)</strong>',
      gtRotZero: 'Rot err: <strong>0°</strong>',
      posCell: (pd, med) => `Pos: <strong>${pd}</strong> <span class="sub-muted">(med ${med})</span>`,
      rotCell: (rd, med) => `Rot: <strong>${rd}</strong> <span class="sub-muted">(med ${med})</span>`,
      readoutHdr: (vid, n) => `<strong>Per-Arm Frame Readout · View <code>${vid}</code></strong><span class="sub-muted">${n} arms</span>`,
      loadError: 'Could not load KITTI workbench data (kitti_workbench.js).'
    };

    const WB_EN_REPLACEMENTS = [
      ['★ KITTI GT 真值轨迹', '★ KITTI GT Trajectory'],
      ['KITTI GT 真值轨迹', 'KITTI GT Trajectory'],
      ['KITTI GT 真值', 'KITTI GT'],
      ['大规模闭环', 'Large-Scale Loop'],
      ['高速公路退化', 'Highway Degeneracy'],
      ['8字交叉闭环', 'Figure-8 Loop'],
      ['乡村道路', 'Country Road'],
      ['无序长直道', 'Unordered Straight'],
      ['市区多回环', 'Urban Multi-Loop'],
      ['无序矩形闭环', 'Unordered Rectangular Loop'],
      ['城市闭环 · 无双目先验', 'Urban Loop · No Stereo Prior'],
      ['无序山区闭环', 'Unordered Mountain Loop'],
      ['双目序列', 'Stereo Sequence'],
      ['原生 COLMAP SIFT', 'Native COLMAP SIFT'],
      ['同源 CoFEM v2.1', 'Shared CoFEM v2.1'],
      ['CoFEM v2.2 无序', 'CoFEM v2.2 Unordered'],
      ['共享 COLMAP SIFT', 'Shared COLMAP SIFT']
    ];
    function localizeWbText(val) {
      let s = String(val ?? '');
      if (isZh || !s) return s;
      for (const [zhText, enText] of WB_EN_REPLACEMENTS) {
        if (s.includes(zhText)) s = s.split(zhText).join(enText);
      }
      return s.replace(/(\d+v)\s+(?!·)/, '$1 · ');
    }

    const PALETTE = ['#1d4ed8', '#ea580c', '#2563eb', '#f97316', '#7c3aed', '#0891b2', '#be185d', '#4f46e5', '#65a30d', '#475569'];
    const NAMED_COLORS = {
      __gt__: '#0f172a',
      posts_v11_cofem22: '#1d4ed8',
      posts_v11_sift: '#1d4ed8',
      glomap_sift: '#ea580c',
      glomap: '#ea580c',
      glomap_optk: '#ea580c',
      glomap_opt_k: '#ea580c',
      glomap_optk_calib: '#ea580c',
      glomap_optk_blind: '#ea580c',
      glomap_optk_exif: '#ea580c',
      mgsfm_freecam_sift: '#ea580c',
      mgsfm_freecam: '#ea580c',
      posdk_v213: '#1d4ed8',
      posdk: '#1d4ed8',
      pomvg_v220_calib_auto: '#1d4ed8',
      pomvg_v220_blind_auto: '#1d4ed8',
      pomvg_v220_calib_all11: '#1d4ed8',
      pomvg_v220_blind_all11: '#1d4ed8',
      pomvg_v220_auto: '#1d4ed8',
      auto_selfcalib: '#1d4ed8',
      openmvg_rs_g_sift: '#7c3aed',
      openmvg_rs_global_optk: '#dc2626',
      openmvg_rs_calib: '#ea580c',
      openmvg_rs_blind: '#ea580c',
      openmvg_rs_exif: '#ea580c'
    };
    const isGlomapWbArm = arm => /^(glomap|openmvg)/i.test(String(arm || ''));
    const isBlindWbArm = arm => /blind/i.test(String(arm || ''));

    const qs = sel => wbRoot.querySelector(sel);
    const qsa = sel => Array.from(wbRoot.querySelectorAll(sel));
    const esc = val => String(val ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    function isPosdkArm(arm) {
      const a = String(arm || '').toLowerCase();
      return a.startsWith('posdk') || a.startsWith('posts_') || a.startsWith('pomvg') || a.startsWith('auto_selfcalib') || a.startsWith('v60_') || a.startsWith('v61_') || a.startsWith('v52_') || a.startsWith('gen6_') || a.startsWith('ours');
    }
    function fmtLengthMm(mm) {
      if (mm == null || !Number.isFinite(Number(mm))) return '—';
      const v = Number(mm);
      if (v >= 1000) return `${(v / 1000).toFixed(3)} m`;
      return `${v.toFixed(2)} mm`;
    }

    let scenes = {};
    let selectedSceneKey = '';
    let projMode = 'pca_top';
    let alignMode = 'ransac';
    let hoverIdx = 0;
    let schemeSearch = '';
    let zoom = { scale: 1.0, dx: 0.0, dy: 0.0 };
    let dragging = false;
    let dragStart = { x: 0, y: 0 };
    const methodColors = {};
    const visibleMethods = {};
    let booted = false;

    wbCancelDrag = () => { dragging = false; };

    function ensureMethodStyles(arms) {
      arms.forEach((arm, idx) => {
        if (!methodColors[arm]) {
          methodColors[arm] = NAMED_COLORS[arm] || PALETTE[idx % PALETTE.length];
        }
        if (visibleMethods[arm] === undefined) visibleMethods[arm] = true;
      });
    }

    function reconcileKeyedChildren(container, descriptors, onNodeCreated) {
      if (!container) return;
      const existingByKey = new Map();
      for (const child of Array.from(container.children)) {
        const k = child.dataset ? child.dataset.rowKey : '';
        if (k && !existingByKey.has(k)) existingByKey.set(k, child);
      }
      const tpl = document.createElement('template');
      for (let i = 0; i < descriptors.length; i++) {
        const d = descriptors[i];
        let node = existingByKey.get(d.key);
        if (node && node.dataset.rowSig === d.sig) {
          existingByKey.delete(d.key);
        } else {
          tpl.innerHTML = d.html.trim();
          const fresh = tpl.content.firstElementChild;
          if (!fresh) continue;
          fresh.dataset.rowKey = d.key;
          fresh.dataset.rowSig = d.sig;
          if (onNodeCreated) onNodeCreated(fresh, d);
          if (node) {
            container.replaceChild(fresh, node);
            existingByKey.delete(d.key);
          } else {
            container.insertBefore(fresh, container.children[i] || null);
          }
          node = fresh;
        }
        if (container.children[i] !== node) container.insertBefore(node, container.children[i] || null);
      }
      for (const stale of existingByKey.values()) stale.remove();
      while (container.children.length > descriptors.length) container.lastElementChild?.remove();
    }

    function resolveMethodSeries(m) {
      if (!m) return {};
      if (alignMode === 'ransac' && m.pca_ransac) {
        return {
          pca: m.pca_ransac,
          xy: m.xy_ransac || m.pca_ransac,
          pos_diff_mm: m.pos_diff_ransac_mm || m.pos_diff_mm,
          rot_diff_deg: m.rot_diff_ransac_deg || m.rot_diff_deg,
          local_scale: m.local_scale_ransac || m.local_scale,
          step_len: m.step_len,
          pos_med_mm: m.pos_diff_ransac_med_mm ?? m.pos_diff_med_mm
        };
      }
      return {
        pca: m.pca,
        xy: m.xy || m.pca,
        pos_diff_mm: m.pos_diff_mm || m.pos_diff,
        rot_diff_deg: m.rot_diff_deg,
        local_scale: m.local_scale,
        step_len: m.step_len,
        pos_med_mm: m.pos_diff_med_mm
      };
    }

    function getProj2D(pt) {
      if (!pt) return null;
      if (projMode === 'pca_side') return [pt[0], pt[2] ?? pt[1]];
      return [pt[0], pt[1]];
    }

    function currentWorkbenchScene() {
      const keys = Object.keys(scenes);
      if (!keys.length) return null;
      if (!selectedSceneKey || !scenes[selectedSceneKey]) selectedSceneKey = keys[0];
      const sc = scenes[selectedSceneKey];
      if (sc && !sc.scene_key) sc.scene_key = selectedSceneKey;
      return sc;
    }

    function syncWorkbenchSceneSelect() {
      const keys = Object.keys(scenes);
      const sel = qs('#wb-scene-select');
      if (!sel) return false;
      if (!keys.length) {
        if (sel.dataset.sig !== '__empty__') {
          sel.dataset.sig = '__empty__';
          sel.innerHTML = `<option value="">${esc(L.waitScene)}</option>`;
        }
        const cntEl = qs('#wb-scheme-count');
        if (cntEl) cntEl.textContent = L.zeroSchemes;
        return false;
      }
      const sig = keys.map(k => `${k}:${Object.keys(scenes[k].methods || {}).join('+')}`).join('|');
      if (sel.dataset.sig !== sig) {
        sel.dataset.sig = sig;
        const prev = selectedSceneKey;
        sel.innerHTML = keys.map(k => {
          const item = scenes[k];
          const allKeys = Object.keys(item.methods || {});
          const predCount = allKeys.filter(a => a !== '__gt__').length;
          const gtTag = item.has_gt ? 'GT + ' : '';
          const titleDisp = localizeWbText(item.display_title || k);
          return `<option value="${esc(k)}">${esc(titleDisp)} (${gtTag}${predCount} ${esc(L.methodsUnit)} · ${item.view_ids.length} ${esc(L.viewsUnit)})</option>`;
        }).join('');
        if (keys.includes(prev)) sel.value = prev;
        selectedSceneKey = sel.value || keys[0];
      }
      return true;
    }

    function syncWorkbenchControls() {
      if (!syncWorkbenchSceneSelect()) return;
      const sceneObj = currentWorkbenchScene();
      if (!sceneObj) return;
      const arms = Object.keys(sceneObj.methods || {});
      ensureMethodStyles(arms);

      const visCount = arms.filter(a => visibleMethods[a] !== false).length;
      const cntBadge = qs('#wb-scheme-count');
      if (cntBadge) cntBadge.textContent = L.visibleFmt(visCount, arms.length);

      const alignWrap = qs('#wb-align-mode-wrap');
      if (alignWrap) {
        const hasRansac = arms.some(a => Boolean(sceneObj.methods[a]?.pca_ransac));
        alignWrap.hidden = !hasRansac;
      }

      const slider = qs('#wb-frame-slider');
      if (slider) {
        const maxStr = String(Math.max(0, sceneObj.view_ids.length - 1));
        if (slider.max !== maxStr) slider.max = maxStr;
        if (hoverIdx >= sceneObj.view_ids.length) hoverIdx = 0;
        const valStr = String(hoverIdx);
        if (document.activeElement !== slider && slider.value !== valStr) slider.value = valStr;
      }

      const chkBar = qs('#wb-chk-bar');
      if (chkBar) {
        const shownArms = arms.filter(arm => {
          if (!schemeSearch) return true;
          const m = sceneObj.methods[arm];
          return `${arm} ${m?.label || ''} ${localizeWbText(m?.label || '')}`.toLowerCase().includes(schemeSearch);
        });
        const chkDescriptors = shownArms.map(arm => {
          const m = sceneObj.methods[arm];
          const ser = resolveMethodSeries(m);
          const col = methodColors[arm];
          const isVis = Boolean(visibleMethods[arm]);
          const isGt = Boolean(m.is_gt);
          const isPosdk = !isGt && isPosdkArm(arm);
          const isGlomap = !isGt && !isPosdk && isGlomapWbArm(arm);
          const isBlind = !isGt && isBlindWbArm(arm);
          const medPos = ser.pos_med_mm !== undefined && ser.pos_med_mm !== null ? fmtLengthMm(ser.pos_med_mm) : (m.pos_diff_med || '—');
          const medRot = m.rot_diff_med != null ? `${m.rot_diff_med}°` : '';
          const subStats = isGt ? L.gtSub(m.total_views) : L.predSub(m.total_views, medPos, medRot);
          const itemCls = ['scheme-item', isGt ? 'is-gt' : (isPosdk ? 'is-posdk' : (isGlomap ? 'is-glomap' : '')), !isVis ? 'is-muted' : ''].filter(Boolean).join(' ');
          const strokeDash = isGt ? '3,2' : (isBlind ? '5,3' : 'none');
          const strokeSwatch = `<svg class="wb-line-swatch" viewBox="0 0 22 10" width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" stroke="${esc(col)}" stroke-width="2.4" ${strokeDash !== 'none' ? `stroke-dasharray="${strokeDash}"` : ''}/></svg>`;
          const mLabel = localizeWbText(m.label);
          const sig = `${arm}:${mLabel}:${m.total_views}:${medPos}:${medRot}:${isVis}`;
          const htmlStr =
            `<label class="${itemCls}">` +
              `<input type="checkbox" class="plot-chk" data-wb-vis="${esc(arm)}" ${isVis ? 'checked' : ''}>` +
              `<input type="color" class="col-pick" data-wb-col="${esc(arm)}" value="${esc(col)}">` +
              `<span class="scheme-meta">` +
                `<strong class="scheme-name">${strokeSwatch}${esc(mLabel)}</strong>` +
                `<span class="scheme-sub">${esc(subStats)}</span>` +
              `</span>` +
            `</label>`;
          return { key: arm, sig, html: htmlStr };
        });
        reconcileKeyedChildren(chkBar, chkDescriptors, el => {
          el.querySelectorAll('[data-wb-vis]').forEach(cb => {
            cb.addEventListener('change', () => {
              visibleMethods[cb.dataset.wbVis] = cb.checked;
              syncAllVisibilityViews();
            });
          });
          el.querySelectorAll('[data-wb-col]').forEach(cp => {
            cp.addEventListener('input', () => {
              methodColors[cp.dataset.wbCol] = cp.value;
              syncAllVisibilityViews();
            });
          });
        });
        chkBar.querySelectorAll('[data-wb-vis]').forEach(cb => {
          const arm = cb.dataset.wbVis || '';
          const expected = Boolean(visibleMethods[arm]);
          if (cb.checked !== expected) cb.checked = expected;
        });
        chkBar.querySelectorAll('[data-wb-col]').forEach(cp => {
          const arm = cp.dataset.wbCol || '';
          const col = methodColors[arm];
          if (col && document.activeElement !== cp && cp.value !== col) cp.value = col;
          const swLine = cp.closest('.scheme-item')?.querySelector('.wb-line-swatch line');
          if (col && swLine) swLine.setAttribute('stroke', col);
        });
      }
    }

    function computeSceneTransform(sceneObj, w, h, pad) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [arm, m] of Object.entries(sceneObj.methods || {})) {
        if (!visibleMethods[arm]) continue;
        const ser = resolveMethodSeries(m);
        const srcArr = (projMode === 'xy' ? ser.xy : ser.pca) || [];
        for (const p of srcArr) {
          const xy = getProj2D(p);
          if (!xy) continue;
          if (xy[0] < minX) minX = xy[0];
          if (xy[0] > maxX) maxX = xy[0];
          if (xy[1] < minY) minY = xy[1];
          if (xy[1] > maxY) maxY = xy[1];
        }
      }
      if (!Number.isFinite(minX)) { minX = -1; maxX = 1; minY = -1; maxY = 1; }
      const spanX = Math.max(1e-6, maxX - minX);
      const spanY = Math.max(1e-6, maxY - minY);
      const baseScale = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY) * zoom.scale;
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      return {
        tx: x => w * 0.5 + (x - cx) * baseScale + zoom.dx,
        ty: y => h * 0.5 - (y - cy) * baseScale + zoom.dy
      };
    }

    const SERIES_PLOT = { W: 560, H: 152, padL: 76, padR: 14, padT: 24, padB: 20 };

    function renderSeriesSvg(svgId, sceneObj, arms, cfg) {
      const svg = qs(`#${svgId}`);
      if (!svg) return;
      const { W, H, padL, padR, padT, padB } = SERIES_PLOT;
      const n = sceneObj.view_ids.length;
      let yMax = cfg.minCeil || 0.1;
      for (const arm of arms) {
        if (!visibleMethods[arm]) continue;
        const arr = cfg.getter(sceneObj.methods[arm]) || [];
        for (const v of arr) {
          if (v != null && Number.isFinite(v) && v > yMax) yMax = v;
        }
      }
      if (cfg.capMax && yMax > cfg.capMax) yMax = cfg.capMax;
      yMax *= 1.08;
      const xOf = i => padL + (n <= 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
      const yOf = v => H - padB - (Math.max(0, Math.min(yMax, v)) / yMax) * (H - padT - padB);

      const parts = [
        `<text x="10" y="16" font-size="11.5" font-weight="700" class="wb-svg-title">${esc(cfg.title)}</text>`,
        `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" class="wb-svg-axis"/>`,
        `<line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" class="wb-svg-axis"/>`
      ];
      for (const frac of [0, 0.5, 1.0]) {
        const yv = yMax * frac;
        const py = yOf(yv);
        parts.push(`<line x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" class="wb-svg-grid"/>`);
        parts.push(`<text x="${padL - 5}" y="${(py + 3.5).toFixed(1)}" text-anchor="end" font-size="10" class="wb-svg-tick">${esc(cfg.fmt(yv))}</text>`);
      }
      if (cfg.refLine != null && cfg.refLine <= yMax) {
        const ry = yOf(cfg.refLine);
        parts.push(`<line x1="${padL}" y1="${ry.toFixed(1)}" x2="${W - padR}" y2="${ry.toFixed(1)}" class="wb-svg-ref" stroke-dasharray="4,3" stroke-opacity="0.45"/>`);
      }

      for (const arm of arms) {
        if (!visibleMethods[arm]) continue;
        const arr = cfg.getter(sceneObj.methods[arm]) || [];
        const dSegs = [];
        let open = false;
        for (let i = 0; i < arr.length; i++) {
          const val = arr[i];
          if (val == null || !Number.isFinite(val)) { open = false; continue; }
          dSegs.push(`${open ? 'L' : 'M'}${xOf(i).toFixed(1)},${yOf(val).toFixed(1)}`);
          open = true;
        }
        if (dSegs.length) {
          const dash = (!sceneObj.methods[arm]?.is_gt && isBlindWbArm(arm)) ? ' stroke-dasharray="6,4"' : '';
          parts.push(`<path d="${dSegs.join(' ')}" fill="none" stroke="${esc(methodColors[arm])}" stroke-width="1.85"${dash}/>`);
        }
      }

      if (hoverIdx >= 0 && hoverIdx < n) {
        const hx = xOf(hoverIdx);
        parts.push(`<line x1="${hx.toFixed(1)}" y1="${padT}" x2="${hx.toFixed(1)}" y2="${H - padB}" class="wb-svg-cursor" stroke-dasharray="3,3"/>`);
      }
      svg.innerHTML = parts.join('');
    }

    function renderWorkbenchPlots() {
      const sceneObj = currentWorkbenchScene();
      const tsvg = qs('#traj-svg');
      const readout = qs('#wb-hover-readout');
      const trajFoot = qs('#wb-traj-foot');
      const curBadge = qs('#wb-cursor-badge');
      const precBadge = qs('#wb-prec-badge');
      if (!tsvg) return;
      if (!sceneObj) {
        tsvg.innerHTML = `<text x="320" y="320" text-anchor="middle" font-size="14" class="wb-svg-tick">${esc(L.waitPlot)}</text>`;
        if (readout) readout.textContent = L.waitReadout;
        if (trajFoot) trajFoot.textContent = L.waitFoot;
        return;
      }

      const W = 640, H = 640, pad = 38;
      const tf = computeSceneTransform(sceneObj, W, H, pad);
      const arms = Object.keys(sceneObj.methods || {});
      const vid = sceneObj.view_ids[hoverIdx] ?? 0;
      const refLabel = localizeWbText(sceneObj.reference_label);
      if (curBadge) curBadge.textContent = L.cursorFmt(hoverIdx + 1, sceneObj.view_ids.length, vid);
      if (precBadge) precBadge.textContent = L.precFmt(vid, refLabel);

      const hasRansac = arms.some(a => Boolean(sceneObj.methods[a]?.pca_ransac));
      const modeNote = hasRansac ? (alignMode === 'ransac' ? L.modeRansac : L.modeL2) : L.modeFallback;
      const parts = [
        `<text x="14" y="22" font-size="12.2" font-weight="700" class="wb-svg-title">${esc(`${(sceneObj.dataset || '').toUpperCase()} / ${sceneObj.scene} · ${L.refSys}${isZh ? '：' : ': '}${refLabel}${modeNote}`)}</text>`
      ];

      for (const arm of arms) {
        if (!visibleMethods[arm]) continue;
        const m = sceneObj.methods[arm];
        const ser = resolveMethodSeries(m);
        const col = methodColors[arm];
        const isGt = Boolean(m.is_gt);
        const isBlind = !isGt && isBlindWbArm(arm);
        const srcArr = (projMode === 'xy' ? ser.xy : ser.pca) || [];
        const segs = [];
        let open = false;
        for (let i = 0; i < srcArr.length; i++) {
          const xy = getProj2D(srcArr[i]);
          if (!xy) { open = false; continue; }
          segs.push(`${open ? 'L' : 'M'}${tf.tx(xy[0]).toFixed(1)},${tf.ty(xy[1]).toFixed(1)}`);
          open = true;
        }
        if (segs.length > 1) {
          const dashAttr = isGt ? ' stroke-dasharray="3,3"' : (isBlind ? ' stroke-dasharray="7,4"' : '');
          const sw = isGt ? '2.6' : (isBlind ? '2.05' : '2.35');
          parts.push(`<path d="${segs.join(' ')}" fill="none" stroke="${esc(col)}" stroke-width="${sw}"${dashAttr} stroke-opacity="0.95"/>`);
        }
        for (let i = 0; i < srcArr.length; i++) {
          const xy = getProj2D(srcArr[i]);
          if (!xy) continue;
          const isHollowGt = isGt && i !== hoverIdx;
          const isHollowBlind = isBlind && i !== hoverIdx;
          const dotCls = isHollowGt ? ' class="wb-gt-dot"' : '';
          const fillAttr = isHollowBlind ? ' fill="#ffffff"' : ` fill="${esc(col)}"`;
          parts.push(`<circle cx="${tf.tx(xy[0]).toFixed(1)}" cy="${tf.ty(xy[1]).toFixed(1)}" r="${i === hoverIdx ? '5.4' : (isGt ? '2.4' : '1.9')}"${isHollowGt ? dotCls : fillAttr} stroke="${esc(col)}" stroke-width="${isGt ? '1.6' : '1.2'}"/>`);
        }
      }
      tsvg.innerHTML = parts.join('');

      if (trajFoot) {
        const refM = sceneObj.methods[sceneObj.reference_arm] || sceneObj.methods.__gt__;
        const focusArm = arms.find(a => a !== '__gt__' && visibleMethods[a] && isPosdkArm(a))
          || arms.find(a => a !== '__gt__' && visibleMethods[a])
          || arms[0];
        const focusM = focusArm ? sceneObj.methods[focusArm] : null;
        const fmtPt = m => {
          if (!m) return '—';
          const ser = resolveMethodSeries(m);
          const p = ((projMode === 'xy' ? ser.xy : ser.pca) || [])[hoverIdx];
          if (!p) return L.unregistered;
          return p.length >= 3 ? `(${p[0].toFixed(2)}, ${p[1].toFixed(2)}, ${p[2].toFixed(2)})` : `(${p[0].toFixed(2)}, ${p[1].toFixed(2)})`;
        };
        const focusScale = focusM ? (resolveMethodSeries(focusM).local_scale || [])[hoverIdx] : null;
        trajFoot.innerHTML =
          `<strong>${esc(L.cursorLabel)} <code>${vid}</code> (<code>#${hoverIdx + 1}/${sceneObj.view_ids.length}</code>)</strong>` +
          (refM ? ` · ${esc(L.refCoord)} <code>${esc(fmtPt(refM))}</code>` : '') +
          (focusM && focusM !== refM ? ` · <strong>${esc(localizeWbText(focusM.label))}</strong> ${esc(L.coordLabel)} <code>${esc(fmtPt(focusM))}</code>${focusScale != null && Number.isFinite(Number(focusScale)) ? ` (s_loc=${Number(focusScale).toFixed(3)}×)` : ''}` : '');
      }

      const errArms = arms.filter(a => !sceneObj.methods[a]?.is_gt);
      renderSeriesSvg('err-svg', sceneObj, errArms, {
        title: L.posErrTitle(refLabel),
        minCeil: 5.0,
        fmt: v => fmtLengthMm(v),
        getter: m => resolveMethodSeries(m).pos_diff_mm
      });
      renderSeriesSvg('rot-svg', sceneObj, errArms, {
        title: L.rotErrTitle,
        minCeil: 0.05,
        fmt: v => `${v.toFixed(2)}°`,
        getter: m => resolveMethodSeries(m).rot_diff_deg
      });

      const hasLocalScale = errArms.some(a => {
        const ls = resolveMethodSeries(sceneObj.methods[a]).local_scale;
        return Array.isArray(ls) && ls.some(v => v != null && Number.isFinite(v));
      });
      if (hasLocalScale) {
        renderSeriesSvg('scale-svg', sceneObj, arms, {
          title: L.scaleTitle,
          minCeil: 1.35,
          capMax: 4.5,
          refLine: 1.0,
          fmt: v => `${v.toFixed(2)}×`,
          getter: m => resolveMethodSeries(m).local_scale
        });
      } else {
        renderSeriesSvg('scale-svg', sceneObj, arms, {
          title: L.stepTitle,
          minCeil: 0.05,
          fmt: v => v.toFixed(2),
          getter: m => resolveMethodSeries(m).step_len
        });
      }

      if (readout && !(document.activeElement?.dataset?.roCol)) {
        const rows = arms.map(arm => {
          const m = sceneObj.methods[arm];
          const ser = resolveMethodSeries(m);
          const isVis = Boolean(visibleMethods[arm]);
          const isGt = Boolean(m.is_gt);
          const isPosdk = !isGt && isPosdkArm(arm);
          const isGlomap = !isGt && !isPosdk && isGlomapWbArm(arm);
          const col = methodColors[arm] || '#1d4ed8';
          const pd = (ser.pos_diff_mm || [])[hoverIdx];
          const rd = (ser.rot_diff_deg || [])[hoverIdx];
          const medPos = ser.pos_med_mm !== undefined && ser.pos_med_mm !== null ? fmtLengthMm(ser.pos_med_mm) : (m.pos_diff_med ?? '—');
          const mLabel = localizeWbText(m.label);
          const rowClasses = ['ro-row', 'ro-compact', isGt ? 'is-gt' : (isPosdk ? 'is-posdk' : (isGlomap ? 'is-glomap' : '')), !isVis ? 'is-muted' : ''].filter(Boolean).join(' ');
          return (
            `<li class="${rowClasses}">` +
              `<span class="ro-title-wrap">` +
                `<input type="checkbox" class="plot-chk" data-ro-vis="${esc(arm)}" ${isVis ? 'checked' : ''} title="${esc(L.toggleTitle)}">` +
                `<input type="color" class="col-pick" data-ro-col="${esc(arm)}" value="${esc(col)}" title="${esc(L.colorTitle)}">` +
                `<strong class="ro-title-text" title="${esc(mLabel)}">${esc(mLabel)}</strong>` +
              `</span>` +
              (isGt
                ? `<span>${L.gtPosZero}</span><span>${L.gtRotZero}</span>`
                : `<span>${L.posCell(pd != null ? fmtLengthMm(pd) : '—', esc(medPos))}</span>` +
                  `<span>${L.rotCell(rd != null ? `${Number(rd).toFixed(3)}°` : '—', m.rot_diff_med != null ? `${esc(m.rot_diff_med)}°` : '—')}</span>`
              ) +
            `</li>`
          );
        }).join('');
        readout.innerHTML =
          `<div class="ro-hdr">${L.readoutHdr(vid, arms.length)}</div>` +
          `<ul class="ro-list">${rows}</ul>`;
        readout.querySelectorAll('[data-ro-vis]').forEach(cb => {
          cb.addEventListener('change', () => {
            visibleMethods[cb.dataset.roVis] = cb.checked;
            syncAllVisibilityViews();
          });
        });
        readout.querySelectorAll('[data-ro-col]').forEach(cp => {
          cp.addEventListener('input', () => {
            methodColors[cp.dataset.roCol] = cp.value;
            syncAllVisibilityViews();
          });
        });
      }
    }

    function syncAllVisibilityViews() {
      syncWorkbenchControls();
      renderWorkbenchPlots();
    }

    function bindWorkbenchInteractions() {
      const toggleBtn = qs('#wb-toggle-controls');
      const ctrlPanel = qs('#wb-ctrl-panel');
      function setControlsCollapsed(collapsed) {
        wbRoot.classList.toggle('is-controls-collapsed', collapsed);
        if (ctrlPanel) ctrlPanel.hidden = collapsed;
        if (toggleBtn) {
          const lbl = collapsed
            ? (toggleBtn.dataset.labelExpand || 'Show Controls')
            : (toggleBtn.dataset.labelCollapse || 'Hide Controls');
          toggleBtn.setAttribute('aria-expanded', String(!collapsed));
          toggleBtn.setAttribute('aria-label', lbl);
          toggleBtn.setAttribute('title', lbl);
          const arrow = toggleBtn.querySelector('.wb-splitter-arrow');
          if (arrow) arrow.textContent = collapsed ? '▶' : '◀';
        }
      }
      if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
          setControlsCollapsed(!wbRoot.classList.contains('is-controls-collapsed'));
        });
      }
      qs('#wb-scene-select')?.addEventListener('change', ev => {
        selectedSceneKey = ev.target.value;
        hoverIdx = 0;
        zoom = { scale: 1.0, dx: 0.0, dy: 0.0 };
        syncAllVisibilityViews();
      });
      qsa('[data-proj-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          projMode = btn.dataset.projMode || 'pca_top';
          qsa('[data-proj-mode]').forEach(b => {
            const active = b === btn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
          });
          renderWorkbenchPlots();
        });
      });
      qsa('[data-align-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          alignMode = btn.dataset.alignMode || 'ransac';
          qsa('[data-align-mode]').forEach(b => {
            const active = b === btn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
          });
          syncWorkbenchControls();
          renderWorkbenchPlots();
        });
      });
      qs('#wb-reset-zoom')?.addEventListener('click', () => {
        zoom = { scale: 1.0, dx: 0.0, dy: 0.0 };
        renderWorkbenchPlots();
      });
      qs('#wb-check-all')?.addEventListener('click', () => {
        const s = currentWorkbenchScene();
        const arms = s ? Object.keys(s.methods || {}) : Object.keys(visibleMethods);
        arms.forEach(a => { visibleMethods[a] = true; });
        syncAllVisibilityViews();
      });
      qs('#wb-check-posdk')?.addEventListener('click', () => {
        const s = currentWorkbenchScene();
        const arms = s ? Object.keys(s.methods || {}) : Object.keys(visibleMethods);
        arms.forEach(a => { visibleMethods[a] = (a === '__gt__' || isPosdkArm(a)); });
        syncAllVisibilityViews();
      });
      qs('#wb-check-invert')?.addEventListener('click', () => {
        const s = currentWorkbenchScene();
        const arms = s ? Object.keys(s.methods || {}) : Object.keys(visibleMethods);
        arms.forEach(a => {
          if (a === '__gt__') visibleMethods[a] = true;
          else visibleMethods[a] = !visibleMethods[a];
        });
        syncAllVisibilityViews();
      });
      qs('#wb-scheme-search')?.addEventListener('input', ev => {
        schemeSearch = (ev.target.value || '').trim().toLowerCase();
        syncWorkbenchControls();
      });
      qs('#wb-frame-slider')?.addEventListener('input', ev => {
        hoverIdx = Number(ev.target.value || 0);
        renderWorkbenchPlots();
      });
      qs('#wb-step-prev')?.addEventListener('click', () => {
        const s = currentWorkbenchScene();
        if (!s) return;
        hoverIdx = Math.max(0, hoverIdx - 1);
        const sl = qs('#wb-frame-slider');
        if (sl) sl.value = String(hoverIdx);
        renderWorkbenchPlots();
      });
      qs('#wb-step-next')?.addEventListener('click', () => {
        const s = currentWorkbenchScene();
        if (!s) return;
        hoverIdx = Math.min(s.view_ids.length - 1, hoverIdx + 1);
        const sl = qs('#wb-frame-slider');
        if (sl) sl.value = String(hoverIdx);
        renderWorkbenchPlots();
      });

      const tsvg = qs('#traj-svg');
      if (tsvg) {
        tsvg.addEventListener('wheel', ev => {
          ev.preventDefault();
          const factor = ev.deltaY < 0 ? 1.18 : 1 / 1.18;
          zoom.scale = Math.min(Math.max(zoom.scale * factor, 0.5), 18.0);
          renderWorkbenchPlots();
        }, { passive: false });
        tsvg.addEventListener('mousedown', ev => {
          dragging = true;
          dragStart = { x: ev.clientX - zoom.dx, y: ev.clientY - zoom.dy };
        });
        window.addEventListener('mouseup', () => { dragging = false; });
        tsvg.addEventListener('mousemove', ev => {
          if (!dragging) return;
          zoom.dx = ev.clientX - dragStart.x;
          zoom.dy = ev.clientY - dragStart.y;
          renderWorkbenchPlots();
        });
      }

      for (const id of ['err-svg', 'rot-svg', 'scale-svg']) {
        const svg = qs(`#${id}`);
        if (!svg) continue;
        svg.addEventListener('mousemove', ev => {
          const s = currentWorkbenchScene();
          if (!s || !s.view_ids.length) return;
          const rect = svg.getBoundingClientRect();
          const mx = (ev.clientX - rect.left) * (SERIES_PLOT.W / Math.max(1, rect.width));
          const ratio = Math.min(1, Math.max(0, (mx - SERIES_PLOT.padL) / (SERIES_PLOT.W - SERIES_PLOT.padL - SERIES_PLOT.padR)));
          hoverIdx = Math.round(ratio * (s.view_ids.length - 1));
          const sl = qs('#wb-frame-slider');
          if (sl) sl.value = String(hoverIdx);
          renderWorkbenchPlots();
        });
      }

      (wbRoot.closest('.bench-dataset') || root).querySelectorAll('[data-wb-jump]').forEach(btn => {
        btn.addEventListener('click', () => {
          const targetKey = btn.dataset.wbJump;
          const sel = qs('#wb-scene-select');
          if (!sel || !scenes[targetKey]) return;
          sel.value = targetKey;
          sel.dispatchEvent(new Event('change'));
          wbRoot.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
    }

    function boot() {
      if (booted) return;
      const dataObj = getWbData();
      if (!dataObj || !dataObj.scenes) return;
      booted = true;
      scenes = dataObj.scenes;
      bindWorkbenchInteractions();
      syncAllVisibilityViews();
    }

    function showLoadError() {
      const readout = qs('#wb-hover-readout');
      if (readout) readout.textContent = L.loadError;
      const foot = qs('#wb-traj-foot');
      if (foot) foot.textContent = L.loadError;
    }

    function loadViaFetch(src) {
      window.fetch(src)
        .then(resp => {
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          return resp.text();
        })
        .then(txt => {
          const eq = txt.indexOf('=');
          const brace = eq >= 0 ? txt.indexOf('{', eq) : txt.indexOf('{');
          const end = txt.lastIndexOf('}');
          if (brace < 0 || end <= brace) throw new Error('Invalid KITTI workbench payload');
          const parsed = JSON.parse(txt.slice(brace, end + 1));
          window[wbVar] = parsed;
          if (parsed && parsed.scenes) boot();
          else showLoadError();
        })
        .catch(showLoadError);
    }

    const initData = getWbData();
    if (initData && initData.scenes) {
      boot();
    } else {
      renderWorkbenchPlots();
      const targetSrc = wbRoot.dataset.wbSrc || '';
      const existingScript = targetSrc
        ? Array.from(document.querySelectorAll('script[src]')).find(s => s.getAttribute('src') === targetSrc)
        : document.querySelector('script[src*="kitti_workbench.js"]');
      if (targetSrc && /^https:\/\/raw\.githubusercontent\.com\//i.test(targetSrc)) {
        loadViaFetch(targetSrc);
      } else if (existingScript) {
        if (wbFailedScripts.has(existingScript) || wbLoadedScripts.has(existingScript)) {
          if (/^https?:\/\//i.test(targetSrc)) loadViaFetch(targetSrc);
          else showLoadError();
        } else {
          existingScript.addEventListener('load', () => {
            const loadedData = getWbData();
            if (loadedData && loadedData.scenes) boot();
            else showLoadError();
          }, { once: true });
          existingScript.addEventListener('error', () => {
            if (/^https?:\/\//i.test(targetSrc)) loadViaFetch(targetSrc);
            else showLoadError();
          }, { once: true });
        }
      } else if (targetSrc) {
        const sc = document.createElement('script');
        sc.src = targetSrc;
        sc.defer = true;
        sc.addEventListener('load', () => {
          const loadedData = getWbData();
          if (loadedData && loadedData.scenes) boot();
          else showLoadError();
        }, { once: true });
        sc.addEventListener('error', () => {
          if (/^https?:\/\//i.test(targetSrc)) loadViaFetch(targetSrc);
          else showLoadError();
        }, { once: true });
        document.body.appendChild(sc);
      }
    }
    });
  }
  function initV220Cloud3DViewer(root) {
    if (!root.classList.contains('benchmark-v220')) return;
    const cloudDetails = Array.from(root.querySelectorAll('details.v220-clouds[data-cloud3d-scene]'));
    if (!cloudDetails.length) return;

    const isZh = ((root.dataset.lang || document.documentElement.lang || 'zh').toLowerCase().startsWith('zh'));
    const isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    const T = isZh ? {
      modeRotate: '↻ 旋转',
      modeRotateTip: '左键/单指拖拽：PoMVG 3D view 同款四元数虚拟轨迹球自由旋转（中心俯仰/偏航，边缘上下拖拽自由翻滚，无万向节锁）',
      modePan: '✥ 平移',
      modePanTip: '平移视口并同步移动 3D 旋转锚点（右键 / 中键 / Cmd+左键 / Shift+左键均可直接平移）',
      zoomOutTip: '缩小点云视口 (Zoom Out)',
      zoomInTip: '放大点云视口 (Zoom In)',
      zoomResetTip: '点击恢复默认 20% 缩放比例',
      ptSizeLbl: '点大小',
      ptSmallerTip: '缩小点云尺寸 ([ 或 Alt+滚轮)',
      ptLargerTip: '放大点云尺寸 (] 或 Alt+滚轮)',
      resetPca: '重置 PCA',
      resetPcaTip: '恢复默认正立共享 PCA 主视角与中心锚点 (双击空白处 / 按 R)',
      viewFront: '正视',
      viewTop: '俯视',
      viewSide: '侧视',
      flipUp: '↕ 上下翻转',
      flipUpTip: '绕当前视线中心轴翻转点云上下朝向 180° (按 F)',
      syncAll: '🔗 四卡联动',
      syncAllTip: '开启后同一场景各方案共享轨迹球旋转、平移锚点与缩放；关闭后可单独微调某张卡片',
      projOrtho: 'PCA 正交',
      projPersp: '3D 透视',
      projTip: '在正交主成分投影与三维透视投影之间切换',
      colorModes: ['彩色 RGB', '高程伪彩', '单色结构'],
      colorTip: '切换点云着色：原始 RGB / 垂直高程伪彩 / 单色几何结构',
      camsBtn: '📷 相机',
      camsTip: '叠加显示 poses.g2o 相机位姿轨迹与朝向射线 (按 C)',
      bgDark: '深色底',
      bgLight: '浅色底',
      bgTip: '切换点云画布深色 / 浅色背景',
      loadFullHttp: '⚡ 全量 PLY',
      loadFullHttpTip: '通过 HTTP 流式加载原始全量 points.ply 并对齐至当前共享 PCA 坐标系',
      loadLocalPly: '📂 本地 PLY',
      loadLocalPlyTip: '选择或直接拖拽任意本地 .ply 点云文件到视口中检视',
      hintShort: '左键轨迹球旋转 · 右键/Cmd平移(移锚点) · 滚轮缩放 · 双击点云定锚/空白重置',
      loadingPack: '正在加载 3D 点云包…',
      loadingRaw: '正在解析原始全量 PLY…',
      loadErr: '3D 点云包加载失败，已保留静态正立 PCA 预览',
      packBadge: (shown, total, extra) => `3D 交互 · ${shown.toLocaleString()} / ${total.toLocaleString()} pts${extra ? ' · ' + extra : ''}`,
      rawBadge: (shown, total) => `全量原始 PLY · ${shown.toLocaleString()} / ${total.toLocaleString()} pts`,
      customBadge: (name, shown) => `本地 PLY (${name}) · ${shown.toLocaleString()} pts`,
      modalHint: '操作：左键轨迹球自由旋转 · 右键/中键/Cmd/Shift平移(自动重定3D锚点) · 滚轮缩放(Alt+滚轮调点大小) · 双击点云聚焦定锚 / 双击空白或按 R 重置 PCA · 快捷键 1-4 切方案 / [ ] 点大小 / F 翻转 / C 相机'
    } : {
      modeRotate: '↻ Rotate',
      modeRotateTip: 'Left-drag / 1-finger drag: PoMVG 3D-view quaternion virtual trackball (free 3-DoF orbit & edge roll, no gimbal lock)',
      modePan: '✥ Pan',
      modePanTip: 'Pan viewport & move 3D rotation pivot (Right / Middle / Cmd+Left / Shift+Left drag always pans)',
      zoomOutTip: 'Zoom Out',
      zoomInTip: 'Zoom In',
      zoomResetTip: 'Click to reset zoom to default 20%',
      ptSizeLbl: 'Pt Size',
      ptSmallerTip: 'Shrink point size ([ or Alt+Wheel)',
      ptLargerTip: 'Enlarge point size (] or Alt+Wheel)',
      resetPca: 'Reset PCA',
      resetPcaTip: 'Reset to default upright shared-PCA view & origin pivot (Double-click background / R)',
      viewFront: 'Front',
      viewTop: 'Top',
      viewSide: 'Side',
      flipUp: '↕ Flip Up/Down',
      flipUpTip: 'Roll view 180° around current sightline (F)',
      syncAll: '🔗 Sync Views',
      syncAllTip: 'Lock trackball rotation, 3D pivot, and zoom across all cards in this scene',
      projOrtho: 'PCA Ortho',
      projPersp: '3D Persp',
      projTip: 'Toggle between PCA orthographic and 3D perspective projection',
      colorModes: ['RGB Color', 'Elevation', 'Monochrome'],
      colorTip: 'Cycle point shading: RGB / Elevation colormap / Monochrome geometry',
      camsBtn: '📷 Cameras',
      camsTip: 'Toggle camera centers, viewing rays & trajectory from poses.g2o (C)',
      bgDark: 'Dark BG',
      bgLight: 'Light BG',
      bgTip: 'Toggle dark / light canvas background',
      loadFullHttp: '⚡ Full PLY',
      loadFullHttpTip: 'Stream full raw points.ply over HTTP into the shared upright PCA frame',
      loadLocalPly: '📂 Local PLY',
      loadLocalPlyTip: 'Open or drag-and-drop any local .ply file onto a viewport',
      hintShort: 'Drag: Trackball · Right/Cmd-Drag: Pan · Wheel: Zoom · DblClick: Pick Pivot/Reset',
      loadingPack: 'Loading 3D point-cloud pack…',
      loadingRaw: 'Parsing full raw PLY…',
      loadErr: '3D pack unavailable; showing upright PCA preview',
      packBadge: (shown, total, extra) => `3D Live · ${shown.toLocaleString()} / ${total.toLocaleString()} pts${extra ? ' · ' + extra : ''}`,
      rawBadge: (shown, total) => `Full Raw PLY · ${shown.toLocaleString()} / ${total.toLocaleString()} pts`,
      customBadge: (name, shown) => `Local PLY (${name}) · ${shown.toLocaleString()} pts`,
      modalHint: 'Left-drag: Trackball Rotate · Right/Middle/Cmd/Shift-drag: Pan & Move 3D Pivot · Wheel: Zoom (Alt+Wheel: Pt Size) · DblClick point: Focus Pivot / Blank: Reset PCA · Keys: 1-4 / [ ] / F / C / R'
    };

    const TOP_VIEW_DS_RE = /^(lund|kitti|euroc|oxford_spires|tum_dynamic|bonn_rgbd|onedsfm|nrgbd)\//i;
    const ARM_COLORS = {
      pomvg_v220_calib_auto: '#1d4ed8',
      pomvg_v220_auto: '#1d4ed8',
      pomvg_v220_calib_all11: '#1d4ed8',
      pomvg_v220_blind_auto: '#1d4ed8',
      pomvg_v220_blind_all11: '#1d4ed8',
      glomap_optk_calib: '#ea580c',
      glomap_optk_exif: '#ea580c',
      glomap_optk: '#ea580c',
      glomap_optk_blind: '#ea580c',
      openmvg_rs_calib: '#ea580c',
      openmvg_rs_blind: '#ea580c',
      openmvg_rs_exif: '#ea580c'
    };

    const DEFAULT_ZOOM = 0.20;
    const MIN_ZOOM = 0.01;
    const MAX_ZOOM = 35.0;
    const formatZoomPct = z => `${Math.max(1, Math.round(z * 100))}%`;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const deg2rad = d => (d * Math.PI) / 180;

    function elevColormap(t) {
      const x = clamp(t, 0, 1);
      const r = clamp(Math.round(255 * (0.14 + 1.45 * x - 0.55 * x * x)), 20, 255);
      const g = clamp(Math.round(255 * Math.sin(Math.PI * Math.pow(x, 0.88)) * 0.94 + 22), 24, 255);
      const b = clamp(Math.round(255 * (1.0 - 0.88 * x)), 30, 255);
      return [r, g, b];
    }

    function buildElevColors(posFloat32) {
      const n = (posFloat32.length / 3) | 0;
      const out = new Uint8Array(n * 3);
      if (!n) return out;
      const sampleStep = Math.max(1, (n / 2048) | 0);
      const ys = [];
      for (let i = 0; i < n; i += sampleStep) ys.push(posFloat32[i * 3 + 1]);
      ys.sort((a, b) => a - b);
      const yLo = ys[Math.floor(ys.length * 0.03)] ?? ys[0];
      const yHi = ys[Math.min(ys.length - 1, Math.ceil(ys.length * 0.97))] ?? ys[ys.length - 1];
      const span = Math.max(1e-5, yHi - yLo);
      for (let i = 0; i < n; i++) {
        const t = (posFloat32[i * 3 + 1] - yLo) / span;
        const [r, g, b] = elevColormap(t);
        out[i * 3] = r;
        out[i * 3 + 1] = g;
        out[i * 3 + 2] = b;
      }
      return out;
    }

    function buildCameraGeometry(cams, focusRadius) {
      if (!Array.isArray(cams) || !cams.length) return null;
      const tick = Math.max(focusRadius * 0.055, 1e-3);
      const centers = new Float32Array(cams.length * 3);
      const lineVerts = [];
      const lineCols = [];
      for (let i = 0; i < cams.length; i++) {
        const c = cams[i];
        const cx = Number(c[0]) || 0, cy = Number(c[1]) || 0, cz = Number(c[2]) || 0;
        const fx = Number(c[3]) || 0, fy = Number(c[4]) || 0, fz = Number(c[5]) || 0;
        centers[i * 3] = cx;
        centers[i * 3 + 1] = cy;
        centers[i * 3 + 2] = cz;
        if (i > 0) {
          const p = cams[i - 1];
          lineVerts.push(Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0, cx, cy, cz);
          lineCols.push(56, 189, 248, 56, 189, 248);
        }
        const fn = Math.hypot(fx, fy, fz) || 1;
        lineVerts.push(cx, cy, cz, cx + (fx / fn) * tick, cy + (fy / fn) * tick, cz + (fz / fn) * tick);
        lineCols.push(251, 191, 36, 250, 204, 21);
      }
      return {
        centers,
        centerCount: cams.length,
        linePos: new Float32Array(lineVerts),
        lineCol: new Uint8Array(lineCols),
        lineCount: (lineVerts.length / 3) | 0
      };
    }

    function computeMaxRadius(pos) {
      let maxR2 = 1e-4;
      for (let i = 0; i < pos.length; i += 3) {
        const r2 = pos[i] * pos[i] + pos[i + 1] * pos[i + 1] + pos[i + 2] * pos[i + 2];
        if (r2 > maxR2) maxR2 = r2;
      }
      return Math.sqrt(maxR2);
    }

    function decodePackArm(armKey, armObj, focusRadius) {
      const n = Number(armObj.sampled_points) || 0;
      const b64 = armObj.b64 || '';
      if (!n || !b64) {
        return {
          arm: armKey,
          label: armObj.label || armKey,
          pos: new Float32Array(0),
          rgb: new Uint8Array(0),
          elev: new Uint8Array(0),
          count: 0,
          totalPoints: Number(armObj.total_points) || 0,
          maxRadius: Math.max(focusRadius * 2, 1),
          affine3x4: armObj.affine_3x4 || null,
          camGeom: buildCameraGeometry(armObj.cams, focusRadius),
          sourceKind: 'pack',
          gpu: null
        };
      }
      const binStr = window.atob(b64);
      const byteLen = binStr.length;
      const bytes = new Uint8Array(byteLen);
      for (let i = 0; i < byteLen; i++) bytes[i] = binStr.charCodeAt(i);

      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const bmin = armObj.bbox_min || [0, 0, 0];
      const bmax = armObj.bbox_max || [1, 1, 1];
      const sx = (bmax[0] - bmin[0]) / 65535;
      const sy = (bmax[1] - bmin[1]) / 65535;
      const sz = (bmax[2] - bmin[2]) / 65535;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const off = i * 6;
        pos[i * 3] = bmin[0] + dv.getUint16(off, true) * sx;
        pos[i * 3 + 1] = bmin[1] + dv.getUint16(off + 2, true) * sy;
        pos[i * 3 + 2] = bmin[2] + dv.getUint16(off + 4, true) * sz;
      }
      const rgbStart = n * 6;
      const rgb = bytes.slice(rgbStart, rgbStart + n * 3);
      const elev = buildElevColors(pos);
      const camGeom = buildCameraGeometry(armObj.cams, focusRadius);
      return {
        arm: armKey,
        label: armObj.label || armKey,
        pos,
        rgb,
        elev,
        count: n,
        totalPoints: Number(armObj.total_points) || n,
        maxRadius: Math.max(computeMaxRadius(pos), camGeom ? computeMaxRadius(camGeom.centers) : 0, focusRadius * 2, 1e-3),
        affine3x4: armObj.affine_3x4 || null,
        camGeom,
        sourceKind: 'pack',
        customName: '',
        gpu: null
      };
    }

    function autoNormalizeCustomCloud(pos, targetRadius) {
      const n = (pos.length / 3) | 0;
      if (n < 4) return;
      const step = Math.max(1, (n / 4096) | 0);
      const xs = [], ys = [], zs = [];
      for (let i = 0; i < n; i += step) {
        xs.push(pos[i * 3]);
        ys.push(pos[i * 3 + 1]);
        zs.push(pos[i * 3 + 2]);
      }
      xs.sort((a, b) => a - b);
      ys.sort((a, b) => a - b);
      zs.sort((a, b) => a - b);
      const mid = xs.length >> 1;
      const mx = xs[mid], my = ys[mid], mz = zs[mid];
      const ds = [];
      for (let i = 0; i < n; i += step) {
        ds.push(Math.hypot(pos[i * 3] - mx, pos[i * 3 + 1] - my, pos[i * 3 + 2] - mz));
      }
      ds.sort((a, b) => a - b);
      const r90 = Math.max(ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.9))] || 1, 1e-5);
      const sc = (targetRadius * 1.35) / r90;
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (pos[i * 3] - mx) * sc;
        pos[i * 3 + 1] = (pos[i * 3 + 1] - my) * sc;
        pos[i * 3 + 2] = (pos[i * 3 + 2] - mz) * sc;
      }
    }

    function parseRawPlyArrayBuffer(buffer, affine3x4, targetRadius, maxKeep = 450000) {
      const bytes = new Uint8Array(buffer);
      let headerEnd = -1;
      const maxHdr = Math.min(bytes.length, 65536);
      for (let i = 0; i < maxHdr - 10; i++) {
        if (
          bytes[i] === 101 && bytes[i + 1] === 110 && bytes[i + 2] === 100 &&
          bytes[i + 3] === 95 && bytes[i + 4] === 104 && bytes[i + 5] === 101 &&
          bytes[i + 6] === 97 && bytes[i + 7] === 100 && bytes[i + 8] === 101 && bytes[i + 9] === 114
        ) {
          let j = i + 10;
          if (bytes[j] === 13) j++;
          if (bytes[j] === 10) j++;
          headerEnd = j;
          break;
        }
      }
      if (headerEnd < 0) throw new Error('Invalid PLY header');
      const headerText = new TextDecoder('ascii').decode(bytes.subarray(0, headerEnd));
      const lines = headerText.split(/\r?\n/);
      let format = 'ascii';
      let vertexCount = 0;
      let inVertex = false;
      const props = [];
      const TYPE_INFO = {
        char: [1, 'i8'], int8: [1, 'i8'], uchar: [1, 'u8'], uint8: [1, 'u8'],
        short: [2, 'i16'], int16: [2, 'i16'], ushort: [2, 'u16'], uint16: [2, 'u16'],
        int: [4, 'i32'], int32: [4, 'i32'], uint: [4, 'u32'], uint32: [4, 'u32'],
        float: [4, 'f32'], float32: [4, 'f32'], double: [8, 'f64'], float64: [8, 'f64']
      };
      for (const rawLn of lines) {
        const ln = rawLn.trim();
        if (ln.startsWith('format ')) {
          if (ln.includes('binary_little_endian')) format = 'bin_le';
          else if (ln.includes('binary_big_endian')) format = 'bin_be';
          else format = 'ascii';
        } else if (ln.startsWith('element ')) {
          inVertex = ln.startsWith('element vertex ');
          if (inVertex) vertexCount = parseInt(ln.split(/\s+/)[2], 10) || 0;
        } else if (inVertex && ln.startsWith('property ') && !ln.startsWith('property list')) {
          const sp = ln.split(/\s+/);
          if (sp.length >= 3) props.push({ type: sp[1], name: sp[2] });
        }
      }
      if (vertexCount <= 0) throw new Error('PLY contains 0 vertices');

      let strideBytes = 0;
      const propOffsets = {};
      for (const p of props) {
        const ti = TYPE_INFO[p.type];
        if (!ti) {
          if (format !== 'ascii') throw new Error(`Unsupported binary PLY property type: ${p.type}`);
          propOffsets[p.name] = { kind: 'f32', offset: 0 };
          continue;
        }
        propOffsets[p.name] = { size: ti[0], kind: ti[1], offset: strideBytes };
        strideBytes += ti[0];
      }

      const pickName = cands => cands.find(c => propOffsets[c] !== undefined) || null;
      const nx = pickName(['x', 'X']), ny = pickName(['y', 'Y']), nz = pickName(['z', 'Z']);
      if (!nx || !ny || !nz) throw new Error('PLY missing x/y/z properties');
      const nr = pickName(['red', 'diffuse_red', 'r']), ng = pickName(['green', 'diffuse_green', 'g']), nb = pickName(['blue', 'diffuse_blue', 'b']);
      const hasColor = Boolean(nr && ng && nb);

      const step = Math.max(1, Math.ceil(vertexCount / maxKeep));
      const estKeep = Math.ceil(vertexCount / step);
      const pos = new Float32Array(estKeep * 3);
      const rgb = new Uint8Array(estKeep * 3);
      let outIdx = 0;

      const m0 = affine3x4 ? affine3x4[0] : null;
      const m1 = affine3x4 ? affine3x4[1] : null;
      const m2 = affine3x4 ? affine3x4[2] : null;

      if (format !== 'ascii') {
        const le = format === 'bin_le';
        const dv = new DataView(buffer, headerEnd);
        const availVerts = Math.min(vertexCount, Math.floor(dv.byteLength / Math.max(1, strideBytes)));
        const readVal = (base, info) => {
          const o = base + info.offset;
          switch (info.kind) {
            case 'f32': return dv.getFloat32(o, le);
            case 'f64': return dv.getFloat64(o, le);
            case 'u8': return dv.getUint8(o);
            case 'i8': return dv.getInt8(o);
            case 'u16': return dv.getUint16(o, le);
            case 'i16': return dv.getInt16(o, le);
            case 'u32': return dv.getUint32(o, le);
            case 'i32': return dv.getInt32(o, le);
            default: return 0;
          }
        };
        const ix = propOffsets[nx], iy = propOffsets[ny], iz = propOffsets[nz];
        const ir = hasColor ? propOffsets[nr] : null;
        const ig = hasColor ? propOffsets[ng] : null;
        const ib = hasColor ? propOffsets[nb] : null;
        const floatCol = hasColor && (ir.kind === 'f32' || ir.kind === 'f64');
        for (let i = 0; i < availVerts && outIdx < estKeep; i += step) {
          const base = i * strideBytes;
          const x = readVal(base, ix), y = readVal(base, iy), z = readVal(base, iz);
          if (!Number.isFinite(x + y + z)) continue;
          if (m0) {
            pos[outIdx * 3] = m0[0] * x + m0[1] * y + m0[2] * z + m0[3];
            pos[outIdx * 3 + 1] = m1[0] * x + m1[1] * y + m1[2] * z + m1[3];
            pos[outIdx * 3 + 2] = m2[0] * x + m2[1] * y + m2[2] * z + m2[3];
          } else {
            pos[outIdx * 3] = x;
            pos[outIdx * 3 + 1] = y;
            pos[outIdx * 3 + 2] = z;
          }
          if (hasColor) {
            let cr = readVal(base, ir), cg = readVal(base, ig), cb = readVal(base, ib);
            if (floatCol && cr <= 1.0 && cg <= 1.0 && cb <= 1.0) {
              cr *= 255; cg *= 255; cb *= 255;
            }
            rgb[outIdx * 3] = clamp(cr | 0, 0, 255);
            rgb[outIdx * 3 + 1] = clamp(cg | 0, 0, 255);
            rgb[outIdx * 3 + 2] = clamp(cb | 0, 0, 255);
          } else {
            rgb[outIdx * 3] = 180; rgb[outIdx * 3 + 1] = 198; rgb[outIdx * 3 + 2] = 224;
          }
          outIdx++;
        }
      } else {
        const pNames = props.map(p => p.name);
        const ix = pNames.indexOf(nx), iy = pNames.indexOf(ny), iz = pNames.indexOf(nz);
        const ir = hasColor ? pNames.indexOf(nr) : -1;
        const ig = hasColor ? pNames.indexOf(ng) : -1;
        const ib = hasColor ? pNames.indexOf(nb) : -1;
        const bodyText = new TextDecoder('ascii').decode(bytes.subarray(headerEnd));
        let lineStart = 0;
        let vIdx = 0;
        const totalChars = bodyText.length;
        while (lineStart < totalChars && vIdx < vertexCount && outIdx < estKeep) {
          let lineEnd = bodyText.indexOf('\n', lineStart);
          if (lineEnd < 0) lineEnd = totalChars;
          if (vIdx % step === 0) {
            const raw = bodyText.slice(lineStart, lineEnd).trim();
            if (raw) {
              const sp = raw.split(/\s+/);
              const x = parseFloat(sp[ix]), y = parseFloat(sp[iy]), z = parseFloat(sp[iz]);
              if (Number.isFinite(x + y + z)) {
                if (m0) {
                  pos[outIdx * 3] = m0[0] * x + m0[1] * y + m0[2] * z + m0[3];
                  pos[outIdx * 3 + 1] = m1[0] * x + m1[1] * y + m1[2] * z + m1[3];
                  pos[outIdx * 3 + 2] = m2[0] * x + m2[1] * y + m2[2] * z + m2[3];
                } else {
                  pos[outIdx * 3] = x;
                  pos[outIdx * 3 + 1] = y;
                  pos[outIdx * 3 + 2] = z;
                }
                if (hasColor && sp.length > Math.max(ir, ig, ib)) {
                  let cr = parseFloat(sp[ir]), cg = parseFloat(sp[ig]), cb = parseFloat(sp[ib]);
                  if (cr <= 1.0 && cg <= 1.0 && cb <= 1.0 && (sp[ir].includes('.') || sp[ig].includes('.'))) {
                    cr *= 255; cg *= 255; cb *= 255;
                  }
                  rgb[outIdx * 3] = clamp(Math.round(cr), 0, 255);
                  rgb[outIdx * 3 + 1] = clamp(Math.round(cg), 0, 255);
                  rgb[outIdx * 3 + 2] = clamp(Math.round(cb), 0, 255);
                } else {
                  rgb[outIdx * 3] = 180; rgb[outIdx * 3 + 1] = 198; rgb[outIdx * 3 + 2] = 224;
                }
                outIdx++;
              }
            }
          }
          if (lineStart < lineEnd) vIdx++;
          lineStart = lineEnd + 1;
        }
      }

      const finalPos = pos.subarray(0, outIdx * 3);
      const finalRgb = rgb.subarray(0, outIdx * 3);
      if (!affine3x4) autoNormalizeCustomCloud(finalPos, targetRadius);
      return {
        pos: finalPos,
        rgb: finalRgb,
        elev: buildElevColors(finalPos),
        count: outIdx,
        totalPoints: vertexCount,
        maxRadius: Math.max(computeMaxRadius(finalPos), targetRadius * 2, 1e-3)
      };
    }

    function quatNormalize(q) {
      const n = Math.hypot(q[0], q[1], q[2], q[3]);
      if (n < 1e-12) return [0, 0, 0, 1];
      return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
    }

    function quatMul(a, b) {
      const ax = a[0], ay = a[1], az = a[2], aw = a[3];
      const bx = b[0], by = b[1], bz = b[2], bw = b[3];
      return quatNormalize([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz
      ]);
    }

    function quatFromAxisAngleRad(ax, ay, az, angleRad) {
      const len = Math.hypot(ax, ay, az);
      if (len < 1e-12 || Math.abs(angleRad) < 1e-12) return [0, 0, 0, 1];
      const half = angleRad * 0.5;
      const s = Math.sin(half) / len;
      return [ax * s, ay * s, az * s, Math.cos(half)];
    }

    function quatFromYawPitchDeg(yawDeg, pitchDeg) {
      const hy = deg2rad(yawDeg) * 0.5;
      const hp = deg2rad(pitchDeg) * 0.5;
      const qPitch = [Math.sin(hp), 0, 0, Math.cos(hp)];
      const qYaw = [0, Math.sin(hy), 0, Math.cos(hy)];
      return quatMul(qPitch, qYaw);
    }

    function projectToTrackball(mx, my, cssW, cssH) {
      // Exact MeshLab / PoMVG PointCloudItem sphere + C1 hyperbolic sheet trackball
      const radius = Math.max(1.0, Math.min(cssW, cssH) * 0.5);
      const px = (mx - cssW * 0.5) / radius;
      const py = -(my - cssH * 0.5) / radius;
      const d2 = px * px + py * py;
      const z = d2 <= 0.5 ? Math.sqrt(1.0 - d2) : 0.5 / Math.sqrt(d2);
      const inv = 1.0 / Math.hypot(px, py, z);
      return [px * inv, py * inv, z * inv];
    }

    function cameraBasis(cam) {
      const q = cam.quat || [0, 0, 0, 1];
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const xx = x * x, yy = y * y, zz = z * z;
      const xy = x * y, xz = x * z, yz = y * z;
      const xw = x * w, yw = y * w, zw = z * w;
      return {
        right: [1 - 2 * (yy + zz), 2 * (xy - zw), 2 * (xz + yw)],
        up: [2 * (xy + zw), 1 - 2 * (xx + zz), 2 * (yz - xw)],
        fwd: [2 * (xz - yw), 2 * (yz + xw), 1 - 2 * (xx + yy)]
      };
    }

    function createSharedRenderer() {
      const glCanvas = document.createElement('canvas');
      glCanvas.width = 640;
      glCanvas.height = 360;
      let gl = null;
      let progPts = null;
      let progLine = null;
      let maxPtRange = 32;

      function compile(type, src) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          gl.deleteShader(sh);
          return null;
        }
        return sh;
      }
      function link(vsSrc, fsSrc) {
        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        if (!vs || !fs) return null;
        const p = gl.createProgram();
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.linkProgram(p);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
          gl.deleteProgram(p);
          return null;
        }
        return p;
      }

      try {
        const attrs = { alpha: false, antialias: true, depth: true, preserveDrawingBuffer: true };
        gl = glCanvas.getContext('webgl', attrs) || glCanvas.getContext('experimental-webgl', attrs);
      } catch {
        gl = null;
      }

      if (gl) {
        const vsPts = `
          attribute vec3 aPos;
          attribute vec3 aRgb;
          attribute vec3 aElev;
          uniform vec3 uRight;
          uniform vec3 uUp;
          uniform vec3 uFwd;
          uniform vec3 uTarget;
          uniform float uFlipXY;
          uniform float uProjMode;
          uniform float uHalfH;
          uniform float uAspect;
          uniform float uDepthSpan;
          uniform float uCamDist;
          uniform float uFovScale;
          uniform float uNear;
          uniform float uFar;
          uniform float uPointSize;
          uniform float uMaxPointSize;
          uniform float uColorMode;
          uniform vec3 uMonoColor;
          varying vec3 vCol;
          varying float vPtSize;
          void main() {
            vec3 p = vec3(aPos.x * uFlipXY, aPos.y * uFlipXY, aPos.z) - uTarget;
            float vx = dot(p, uRight);
            float vy = dot(p, uUp);
            float vz = dot(p, uFwd);
            if (uProjMode < 0.5) {
              gl_Position = vec4(vx / (uHalfH * uAspect), vy / uHalfH, clamp(-vz / uDepthSpan, -0.999, 0.999), 1.0);
              vPtSize = clamp(uPointSize, 1.0, uMaxPointSize);
            } else {
              float d = uCamDist - vz;
              float clipZ = ((uFar + uNear) * d - 2.0 * uFar * uNear) / max(uFar - uNear, 1e-4);
              gl_Position = vec4(vx * (uFovScale / uAspect), vy * uFovScale, clipZ, d);
              float atten = sqrt(clamp(uCamDist / max(d, uNear), 0.35, 5.5));
              vPtSize = clamp(uPointSize * atten, 1.0, uMaxPointSize);
            }
            gl_PointSize = vPtSize;
            if (uColorMode < 0.5) {
              vCol = max(aRgb, vec3(0.08));
            } else if (uColorMode < 1.5) {
              vCol = aElev;
            } else {
              vCol = uMonoColor;
            }
          }
        `;
        const fsPts = `
          precision mediump float;
          varying vec3 vCol;
          varying float vPtSize;
          void main() {
            if (vPtSize >= 2.1) {
              vec2 c = gl_PointCoord - vec2(0.5);
              float r2 = dot(c, c);
              if (r2 > 0.25) discard;
              float shade = 0.92 + 0.14 * (0.25 - r2) * 4.0;
              gl_FragColor = vec4(clamp(vCol * shade, 0.0, 1.0), 1.0);
            } else {
              gl_FragColor = vec4(vCol, 1.0);
            }
          }
        `;
        const vsLine = `
          attribute vec3 aPos;
          attribute vec3 aCol;
          uniform vec3 uRight;
          uniform vec3 uUp;
          uniform vec3 uFwd;
          uniform vec3 uTarget;
          uniform float uFlipXY;
          uniform float uProjMode;
          uniform float uHalfH;
          uniform float uAspect;
          uniform float uDepthSpan;
          uniform float uCamDist;
          uniform float uFovScale;
          uniform float uNear;
          uniform float uFar;
          uniform float uPointSize;
          varying vec3 vCol;
          void main() {
            vec3 p = vec3(aPos.x * uFlipXY, aPos.y * uFlipXY, aPos.z) - uTarget;
            float vx = dot(p, uRight);
            float vy = dot(p, uUp);
            float vz = dot(p, uFwd);
            if (uProjMode < 0.5) {
              gl_Position = vec4(vx / (uHalfH * uAspect), vy / uHalfH, clamp(-vz / uDepthSpan, -0.999, 0.999), 1.0);
            } else {
              float d = uCamDist - vz;
              float clipZ = ((uFar + uNear) * d - 2.0 * uFar * uNear) / max(uFar - uNear, 1e-4);
              gl_Position = vec4(vx * (uFovScale / uAspect), vy * uFovScale, clipZ, d);
            }
            gl_PointSize = uPointSize;
            vCol = aCol;
          }
        `;
        const fsLine = `
          precision mediump float;
          varying vec3 vCol;
          void main() {
            gl_FragColor = vec4(vCol, 1.0);
          }
        `;
        progPts = link(vsPts, fsPts);
        progLine = link(vsLine, fsLine);
        if (!progPts || !progLine) {
          gl = null;
        } else {
          const r = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
          if (r && r.length >= 2) maxPtRange = Math.max(8, r[1]);
        }
      }

      const locPts = gl ? {
        aPos: gl.getAttribLocation(progPts, 'aPos'),
        aRgb: gl.getAttribLocation(progPts, 'aRgb'),
        aElev: gl.getAttribLocation(progPts, 'aElev'),
        uRight: gl.getUniformLocation(progPts, 'uRight'),
        uUp: gl.getUniformLocation(progPts, 'uUp'),
        uFwd: gl.getUniformLocation(progPts, 'uFwd'),
        uTarget: gl.getUniformLocation(progPts, 'uTarget'),
        uFlipXY: gl.getUniformLocation(progPts, 'uFlipXY'),
        uProjMode: gl.getUniformLocation(progPts, 'uProjMode'),
        uHalfH: gl.getUniformLocation(progPts, 'uHalfH'),
        uAspect: gl.getUniformLocation(progPts, 'uAspect'),
        uDepthSpan: gl.getUniformLocation(progPts, 'uDepthSpan'),
        uCamDist: gl.getUniformLocation(progPts, 'uCamDist'),
        uFovScale: gl.getUniformLocation(progPts, 'uFovScale'),
        uNear: gl.getUniformLocation(progPts, 'uNear'),
        uFar: gl.getUniformLocation(progPts, 'uFar'),
        uPointSize: gl.getUniformLocation(progPts, 'uPointSize'),
        uMaxPointSize: gl.getUniformLocation(progPts, 'uMaxPointSize'),
        uColorMode: gl.getUniformLocation(progPts, 'uColorMode'),
        uMonoColor: gl.getUniformLocation(progPts, 'uMonoColor')
      } : null;

      const locLine = gl ? {
        aPos: gl.getAttribLocation(progLine, 'aPos'),
        aCol: gl.getAttribLocation(progLine, 'aCol'),
        uRight: gl.getUniformLocation(progLine, 'uRight'),
        uUp: gl.getUniformLocation(progLine, 'uUp'),
        uFwd: gl.getUniformLocation(progLine, 'uFwd'),
        uTarget: gl.getUniformLocation(progLine, 'uTarget'),
        uFlipXY: gl.getUniformLocation(progLine, 'uFlipXY'),
        uProjMode: gl.getUniformLocation(progLine, 'uProjMode'),
        uHalfH: gl.getUniformLocation(progLine, 'uHalfH'),
        uAspect: gl.getUniformLocation(progLine, 'uAspect'),
        uDepthSpan: gl.getUniformLocation(progLine, 'uDepthSpan'),
        uCamDist: gl.getUniformLocation(progLine, 'uCamDist'),
        uFovScale: gl.getUniformLocation(progLine, 'uFovScale'),
        uNear: gl.getUniformLocation(progLine, 'uNear'),
        uFar: gl.getUniformLocation(progLine, 'uFar'),
        uPointSize: gl.getUniformLocation(progLine, 'uPointSize')
      } : null;

      function ensureGpuBuffers(model) {
        if (!gl) return null;
        if (model.gpu && !model.gpuDirty) return model.gpu;
        if (model.gpu) {
          if (model.gpu.posBuf) gl.deleteBuffer(model.gpu.posBuf);
          if (model.gpu.rgbBuf) gl.deleteBuffer(model.gpu.rgbBuf);
          if (model.gpu.elevBuf) gl.deleteBuffer(model.gpu.elevBuf);
          if (model.gpu.camLinePos) gl.deleteBuffer(model.gpu.camLinePos);
          if (model.gpu.camLineCol) gl.deleteBuffer(model.gpu.camLineCol);
          if (model.gpu.camPtPos) gl.deleteBuffer(model.gpu.camPtPos);
          if (model.gpu.camPtCol) gl.deleteBuffer(model.gpu.camPtCol);
        }
        const posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, model.pos, gl.STATIC_DRAW);

        const rgbBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, rgbBuf);
        gl.bufferData(gl.ARRAY_BUFFER, model.rgb, gl.STATIC_DRAW);

        const elevBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, elevBuf);
        gl.bufferData(gl.ARRAY_BUFFER, model.elev, gl.STATIC_DRAW);

        let camLinePos = null, camLineCol = null, camPtPos = null, camPtCol = null;
        if (model.camGeom && model.camGeom.lineCount > 0) {
          camLinePos = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, camLinePos);
          gl.bufferData(gl.ARRAY_BUFFER, model.camGeom.linePos, gl.STATIC_DRAW);

          camLineCol = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, camLineCol);
          gl.bufferData(gl.ARRAY_BUFFER, model.camGeom.lineCol, gl.STATIC_DRAW);

          camPtPos = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, camPtPos);
          gl.bufferData(gl.ARRAY_BUFFER, model.camGeom.centers, gl.STATIC_DRAW);

          const ptCols = new Uint8Array(model.camGeom.centerCount * 3);
          for (let i = 0; i < model.camGeom.centerCount; i++) {
            ptCols[i * 3] = 244;
            ptCols[i * 3 + 1] = 63;
            ptCols[i * 3 + 2] = 94;
          }
          camPtCol = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, camPtCol);
          gl.bufferData(gl.ARRAY_BUFFER, ptCols, gl.STATIC_DRAW);
        }

        model.gpu = { posBuf, rgbBuf, elevBuf, camLinePos, camLineCol, camPtPos, camPtCol };
        model.gpuDirty = false;
        return model.gpu;
      }

      function renderSoftware2D(targetCanvas, model, cam, opts) {
        const ctx = targetCanvas.getContext('2d');
        if (!ctx) return;
        const w = targetCanvas.width;
        const h = targetCanvas.height;
        if (w <= 0 || h <= 0) return;
        const imgData = ctx.createImageData(w, h);
        const buf32 = new Uint32Array(imgData.data.buffer);
        const bgVal = opts.lightBg ? 0xfffcfaf8 : 0xff2a170f;
        buf32.fill(bgVal);
        const zbuf = new Float32Array(w * h);
        zbuf.fill(-1e30);

        const basis = cameraBasis(cam);
        const rx = basis.right[0], ry = basis.right[1], rz = basis.right[2];
        const ux = basis.up[0], uy = basis.up[1], uz = basis.up[2];
        const fx = basis.fwd[0], fy = basis.fwd[1], fz = basis.fwd[2];
        const tx = cam.target[0], ty = cam.target[1], tz = cam.target[2];

        const halfH = Math.max(opts.focusRadius / (0.90 * cam.zoom), 1e-6);
        const aspect = w / Math.max(1, h);
        const isPersp = opts.projMode === 'persp';
        const fovScale = 1.0 / Math.tan(deg2rad(19));
        const camDist = halfH * fovScale;
        const near = Math.max(opts.focusRadius * 0.004, camDist * 0.012);
        const ptPx = clamp(Math.round(opts.pointSize * opts.dpr), 1, 14);
        const halfPt = ptPx >> 1;

        const pos = model.pos;
        const colArr = opts.colorMode === 1 ? model.elev : model.rgb;
        const mono = opts.lightBg ? [37, 99, 235] : [147, 197, 253];
        const n = model.count;

        for (let i = 0; i < n; i++) {
          const i3 = i * 3;
          const px0 = pos[i3] - tx;
          const py0 = pos[i3 + 1] - ty;
          const pz0 = pos[i3 + 2] - tz;
          const vx = px0 * rx + py0 * ry + pz0 * rz;
          const vy = px0 * ux + py0 * uy + pz0 * uz;
          const vz = px0 * fx + py0 * fy + pz0 * fz;

          let ndcX, ndcY, depthKey;
          if (!isPersp) {
            ndcX = vx / (halfH * aspect);
            ndcY = vy / halfH;
            depthKey = vz;
          } else {
            const d = camDist - vz;
            if (d <= near) continue;
            ndcX = (vx * fovScale) / (aspect * d);
            ndcY = (vy * fovScale) / d;
            depthKey = -d;
          }
          if (ndcX < -1.05 || ndcX > 1.05 || ndcY < -1.05 || ndcY > 1.05) continue;
          const sx = ((ndcX * 0.5 + 0.5) * w) | 0;
          const sy = ((0.5 - ndcY * 0.5) * h) | 0;

          let cr, cg, cb;
          if (opts.colorMode === 2) {
            cr = mono[0]; cg = mono[1]; cb = mono[2];
          } else {
            cr = Math.max(colArr[i3], 22);
            cg = Math.max(colArr[i3 + 1], 22);
            cb = Math.max(colArr[i3 + 2], 22);
          }
          const packed = (255 << 24) | (cb << 16) | (cg << 8) | cr;

          for (let dy = -halfPt; dy < -halfPt + ptPx; dy++) {
            const yy = sy + dy;
            if (yy < 0 || yy >= h) continue;
            const rowOff = yy * w;
            for (let dx = -halfPt; dx < -halfPt + ptPx; dx++) {
              const xx = sx + dx;
              if (xx < 0 || xx >= w) continue;
              const idx = rowOff + xx;
              if (depthKey >= zbuf[idx]) {
                zbuf[idx] = depthKey;
                buf32[idx] = packed;
              }
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
      }

      function renderToCanvas(targetCanvas, model, cam, opts) {
        if (!targetCanvas || !model) return;
        const rect = targetCanvas.getBoundingClientRect();
        const cssW = Math.max(16, Math.round(rect.width || targetCanvas.width || 640));
        const cssH = Math.max(16, Math.round(rect.height || targetCanvas.height || 360));
        const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
        const w = Math.round(cssW * dpr);
        const h = Math.round(cssH * dpr);
        if (targetCanvas.width !== w || targetCanvas.height !== h) {
          targetCanvas.width = w;
          targetCanvas.height = h;
        }
        opts.dpr = dpr;

        if (!gl) {
          renderSoftware2D(targetCanvas, model, cam, opts);
          return;
        }

        if (glCanvas.width < w || glCanvas.height < h) {
          glCanvas.width = Math.max(glCanvas.width, w);
          glCanvas.height = Math.max(glCanvas.height, h);
        }
        const gpu = ensureGpuBuffers(model);
        if (!gpu) {
          renderSoftware2D(targetCanvas, model, cam, opts);
          return;
        }

        const glH = glCanvas.height;
        gl.viewport(0, glH - h, w, h);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, glH - h, w, h);
        if (opts.lightBg) {
          gl.clearColor(0.973, 0.980, 0.988, 1.0);
        } else {
          gl.clearColor(0.059, 0.090, 0.165, 1.0);
        }
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LESS);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const basis = cameraBasis(cam);
        const halfH = Math.max(opts.focusRadius / (0.90 * cam.zoom), 1e-6);
        const aspect = w / Math.max(1, h);
        const targetNorm = Math.hypot(cam.target[0], cam.target[1], cam.target[2]);
        const depthSpan = Math.max(model.maxRadius * 1.8 + targetNorm, opts.focusRadius * 20.0, halfH * 2.5, 1.0);
        const fovScale = 1.0 / Math.tan(deg2rad(19));
        const camDist = halfH * fovScale;
        const near = Math.max(opts.focusRadius * 0.004, camDist * 0.012);
        const far = camDist + depthSpan * 2.2;
        const flipXY = 1.0;
        const isPersp = opts.projMode === 'persp' ? 1.0 : 0.0;
        const zoomBoost = isPersp > 0.5 ? 1.0 : Math.pow(clamp(cam.zoom, 0.7, 12.0), 0.16);
        const ptDevicePx = clamp(opts.pointSize * dpr * zoomBoost, 1.0, maxPtRange);

        if (model.count > 0) {
          gl.useProgram(progPts);
          gl.uniform3fv(locPts.uRight, basis.right);
          gl.uniform3fv(locPts.uUp, basis.up);
          gl.uniform3fv(locPts.uFwd, basis.fwd);
          gl.uniform3fv(locPts.uTarget, cam.target);
          gl.uniform1f(locPts.uFlipXY, flipXY);
          gl.uniform1f(locPts.uProjMode, isPersp);
          gl.uniform1f(locPts.uHalfH, halfH);
          gl.uniform1f(locPts.uAspect, aspect);
          gl.uniform1f(locPts.uDepthSpan, depthSpan);
          gl.uniform1f(locPts.uCamDist, camDist);
          gl.uniform1f(locPts.uFovScale, fovScale);
          gl.uniform1f(locPts.uNear, near);
          gl.uniform1f(locPts.uFar, far);
          gl.uniform1f(locPts.uPointSize, ptDevicePx);
          gl.uniform1f(locPts.uMaxPointSize, maxPtRange);
          gl.uniform1f(locPts.uColorMode, opts.colorMode);
          gl.uniform3fv(locPts.uMonoColor, opts.lightBg ? [0.145, 0.388, 0.922] : [0.576, 0.773, 0.992]);

          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
          gl.enableVertexAttribArray(locPts.aPos);
          gl.vertexAttribPointer(locPts.aPos, 3, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.rgbBuf);
          gl.enableVertexAttribArray(locPts.aRgb);
          gl.vertexAttribPointer(locPts.aRgb, 3, gl.UNSIGNED_BYTE, true, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.elevBuf);
          gl.enableVertexAttribArray(locPts.aElev);
          gl.vertexAttribPointer(locPts.aElev, 3, gl.UNSIGNED_BYTE, true, 0, 0);

          gl.drawArrays(gl.POINTS, 0, model.count);
          gl.disableVertexAttribArray(locPts.aPos);
          gl.disableVertexAttribArray(locPts.aRgb);
          gl.disableVertexAttribArray(locPts.aElev);
        }

        if (opts.showCams && gpu.camLinePos && model.camGeom) {
          gl.useProgram(progLine);
          gl.uniform3fv(locLine.uRight, basis.right);
          gl.uniform3fv(locLine.uUp, basis.up);
          gl.uniform3fv(locLine.uFwd, basis.fwd);
          gl.uniform3fv(locLine.uTarget, cam.target);
          gl.uniform1f(locLine.uFlipXY, flipXY);
          gl.uniform1f(locLine.uProjMode, isPersp);
          gl.uniform1f(locLine.uHalfH, halfH);
          gl.uniform1f(locLine.uAspect, aspect);
          gl.uniform1f(locLine.uDepthSpan, depthSpan);
          gl.uniform1f(locLine.uCamDist, camDist);
          gl.uniform1f(locLine.uFovScale, fovScale);
          gl.uniform1f(locLine.uNear, near);
          gl.uniform1f(locLine.uFar, far);
          const camPtScale = Math.pow(clamp(cam.zoom, MIN_ZOOM, 4.0), 0.35);
          gl.uniform1f(locLine.uPointSize, clamp(4.5 * camPtScale * dpr, 1.6 * dpr, maxPtRange));

          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.camLinePos);
          gl.enableVertexAttribArray(locLine.aPos);
          gl.vertexAttribPointer(locLine.aPos, 3, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.camLineCol);
          gl.enableVertexAttribArray(locLine.aCol);
          gl.vertexAttribPointer(locLine.aCol, 3, gl.UNSIGNED_BYTE, true, 0, 0);

          gl.drawArrays(gl.LINES, 0, model.camGeom.lineCount);

          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.camPtPos);
          gl.vertexAttribPointer(locLine.aPos, 3, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, gpu.camPtCol);
          gl.vertexAttribPointer(locLine.aCol, 3, gl.UNSIGNED_BYTE, true, 0, 0);
          gl.drawArrays(gl.POINTS, 0, model.camGeom.centerCount);

          gl.disableVertexAttribArray(locLine.aPos);
          gl.disableVertexAttribArray(locLine.aCol);
        }

        gl.disable(gl.SCISSOR_TEST);
        const ctx2d = targetCanvas.getContext('2d');
        if (ctx2d) {
          ctx2d.drawImage(glCanvas, 0, 0, w, h, 0, 0, w, h);
        }
      }

      return { renderToCanvas, isWebGL: Boolean(gl) };
    }

    const renderer = createSharedRenderer();
    const scriptPromises = new Map();

    async function fetchScenePackJson(sceneKey, srcUrl) {
      const resp = await window.fetch(srcUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${srcUrl}`);
      const txt = await resp.text();
      const start = txt.indexOf(']={');
      if (start < 0) throw new Error(`Invalid pack wrapper ${sceneKey}`);
      const end = txt.lastIndexOf(';');
      const pack = JSON.parse(txt.slice(start + 2, end > start ? end : txt.length));
      if (!pack) throw new Error(`Missing pack ${sceneKey}`);
      const reg = (window.POMVG_CLOUD3D_REGISTRY = window.POMVG_CLOUD3D_REGISTRY || {});
      reg[sceneKey] = pack;
      return pack;
    }

    function loadScenePackScript(sceneKey, srcUrl) {
      const reg = window.POMVG_CLOUD3D_REGISTRY;
      if (reg && reg[sceneKey]) return Promise.resolve(reg[sceneKey]);
      if (scriptPromises.has(sceneKey)) return scriptPromises.get(sceneKey);
      let p;
      if (/^https:\/\/raw\.githubusercontent\.com\//i.test(srcUrl)) {
        p = fetchScenePackJson(sceneKey, srcUrl);
      } else {
        p = new Promise((resolve, reject) => {
          const sc = document.createElement('script');
          sc.src = srcUrl;
          sc.async = true;
          sc.onload = () => {
            const pack = (window.POMVG_CLOUD3D_REGISTRY || {})[sceneKey];
            if (pack) resolve(pack);
            else reject(new Error(`Missing pack ${sceneKey}`));
          };
          sc.onerror = () => {
            if (isHttp) {
              fetchScenePackJson(sceneKey, srcUrl).then(resolve, reject);
            } else {
              reject(new Error(`Failed to load ${srcUrl}`));
            }
          };
          document.body.appendChild(sc);
        });
      }
      scriptPromises.set(sceneKey, p);
      return p;
    }

    const hiddenFileInput = document.createElement('input');
    hiddenFileInput.type = 'file';
    hiddenFileInput.accept = '.ply';
    hiddenFileInput.hidden = true;
    root.appendChild(hiddenFileInput);
    let pendingLocalPlyHandler = null;
    hiddenFileInput.addEventListener('change', () => {
      const file = hiddenFileInput.files && hiddenFileInput.files[0];
      if (file && pendingLocalPlyHandler) pendingLocalPlyHandler(file);
      hiddenFileInput.value = '';
    });

    const modalEl = root.querySelector('#v220-ply-modal');
    const modalTitleEl = modalEl?.querySelector('#v220-ply-modal-title');
    const modalSubEl = modalEl?.querySelector('#v220-ply-modal-sub');
    const modalTabsEl = modalEl?.querySelector('#v220-ply-modal-tabs');
    const modalToolbarSlot = modalEl?.querySelector('#v220-ply-modal-toolbar');
    const modalStageEl = modalEl?.querySelector('#v220-ply-modal-stage');
    const modalCanvasEl = modalEl?.querySelector('#v220-ply-modal-canvas');
    const modalHintEl = modalEl?.querySelector('#v220-ply-modal-hint');
    let modalCtx = null;

    function makeDefaultCam(defView) {
      const yaw = Number(defView?.yaw_deg) || 0;
      const pitch = defView?.pitch_deg != null ? (Number(defView.pitch_deg) || 0) : 6;
      const rawZoom = Number(defView?.zoom);
      return {
        quat: quatFromYawPitchDeg(yaw, pitch),
        zoom: Number.isFinite(rawZoom) && rawZoom > 0 ? rawZoom : DEFAULT_ZOOM,
        target: [0, 0, 0],
        flipped: false,
        needsDepthReanchor: false
      };
    }

    function cloneCam(c) {
      return {
        quat: [c.quat[0], c.quat[1], c.quat[2], c.quat[3]],
        zoom: c.zoom,
        target: [c.target[0], c.target[1], c.target[2]],
        flipped: Boolean(c.flipped),
        needsDepthReanchor: Boolean(c.needsDepthReanchor)
      };
    }

    function buildToolbarHtml(sceneState, isModal) {
      const cam = sceneState.getActiveCam();
      const zoomPct = formatZoomPct(cam.zoom);
      const ptTxt = `${sceneState.pointSize.toFixed(1)}px`;
      const projTxt = sceneState.projMode === 'persp' ? T.projPersp : T.projOrtho;
      const colTxt = T.colorModes[sceneState.colorMode] || T.colorModes[0];
      const bgTxt = sceneState.lightBg ? T.bgLight : T.bgDark;
      return (
        `<div class="v220-ply-toolbar" data-modal-bar="${isModal ? '1' : '0'}">` +
          `<div class="v220-ply-ctrl-group">` +
            `<div class="v220-ply-seg" role="group">` +
              `<button type="button" class="v220-ply-btn" data-ply-act="mode-rotate" aria-pressed="${sceneState.dragMode === 'rotate'}" title="${escHtml(T.modeRotateTip)}">${escHtml(T.modeRotate)}</button>` +
              `<button type="button" class="v220-ply-btn" data-ply-act="mode-pan" aria-pressed="${sceneState.dragMode === 'pan'}" title="${escHtml(T.modePanTip)}">${escHtml(T.modePan)}</button>` +
            `</div>` +
          `</div>` +
          `<span class="v220-ply-ctrl-sep"></span>` +
          `<div class="v220-ply-ctrl-group">` +
            `<button type="button" class="v220-ply-btn is-icon" data-ply-act="zoom-out" title="${escHtml(T.zoomOutTip)}">−</button>` +
            `<button type="button" class="v220-ply-readout" data-ply-act="zoom-reset" data-role="zoom-readout" title="${escHtml(T.zoomResetTip)}">${zoomPct}</button>` +
            `<button type="button" class="v220-ply-btn is-icon" data-ply-act="zoom-in" title="${escHtml(T.zoomInTip)}">+</button>` +
          `</div>` +
          `<span class="v220-ply-ctrl-sep"></span>` +
          `<div class="v220-ply-ctrl-group">` +
            `<span class="v220-ply-lbl">${escHtml(T.ptSizeLbl)}</span>` +
            `<button type="button" class="v220-ply-btn is-icon" data-ply-act="pt-dec" title="${escHtml(T.ptSmallerTip)}">−</button>` +
            `<input type="range" class="v220-ply-size-slider" data-ply-act="pt-slider" min="0.6" max="10" step="0.2" value="${sceneState.pointSize.toFixed(1)}">` +
            `<button type="button" class="v220-ply-btn is-icon" data-ply-act="pt-inc" title="${escHtml(T.ptLargerTip)}">+</button>` +
            `<span class="v220-ply-size-val" data-role="pt-readout">${ptTxt}</span>` +
          `</div>` +
          `<span class="v220-ply-ctrl-sep"></span>` +
          `<div class="v220-ply-ctrl-group">` +
            `<button type="button" class="v220-ply-btn" data-ply-act="preset-pca" title="${escHtml(T.resetPcaTip)}">${escHtml(T.resetPca)}</button>` +
            `<button type="button" class="v220-ply-btn" data-ply-act="preset-front">${escHtml(T.viewFront)}</button>` +
            `<button type="button" class="v220-ply-btn" data-ply-act="preset-top">${escHtml(T.viewTop)}</button>` +
            `<button type="button" class="v220-ply-btn" data-ply-act="preset-side">${escHtml(T.viewSide)}</button>` +
            `<button type="button" class="v220-ply-btn" data-ply-act="flip-up" aria-pressed="${Boolean(cam.flipped)}" title="${escHtml(T.flipUpTip)}">${escHtml(T.flipUp)}</button>` +
          `</div>` +
          `<span class="v220-ply-ctrl-sep"></span>` +
          `<div class="v220-ply-ctrl-group">` +
            (sceneState.cards.length > 1
              ? `<button type="button" class="v220-ply-btn" data-ply-act="toggle-sync" aria-pressed="${sceneState.syncCards}" title="${escHtml(T.syncAllTip)}">${escHtml(T.syncAll)}</button>`
              : '') +
            `<button type="button" class="v220-ply-btn" data-ply-act="toggle-proj" aria-pressed="${sceneState.projMode === 'persp'}" title="${escHtml(T.projTip)}">${escHtml(projTxt)}</button>` +
            `<button type="button" class="v220-ply-btn" data-ply-act="cycle-color" title="${escHtml(T.colorTip)}">${escHtml(colTxt)}</button>` +
            `<button type="button" class="v220-ply-btn" data-ply-act="toggle-cams" aria-pressed="${sceneState.showCams}" title="${escHtml(T.camsTip)}">${escHtml(T.camsBtn)}</button>` +
            `<button type="button" class="v220-ply-btn" data-ply-act="toggle-bg" aria-pressed="${sceneState.lightBg}" title="${escHtml(T.bgTip)}">${escHtml(bgTxt)}</button>` +
            (isHttp && sceneState.cards.some(c => Boolean(c.plyHref))
              ? `<button type="button" class="v220-ply-btn" data-ply-act="load-http-ply" title="${escHtml(T.loadFullHttpTip)}">${escHtml(T.loadFullHttp)}</button>`
              : '') +
            `<button type="button" class="v220-ply-btn" data-ply-act="load-local-ply" title="${escHtml(T.loadLocalPlyTip)}">${escHtml(T.loadLocalPly)}</button>` +
          `</div>` +
          (!isModal ? `<span class="v220-ply-hint-pill">${escHtml(T.hintShort)}</span>` : '') +
        `</div>`
      );
    }

    function wireStagePointerInteractions(stageEl, getTargetContext) {
      let activeDrag = null;
      const pointers = new Map();
      let pinchPrev = null;

      stageEl.addEventListener('contextmenu', ev => {
        ev.preventDefault();
      });

      stageEl.addEventListener('dblclick', ev => {
        ev.preventDefault();
        const ctx = getTargetContext();
        if (!ctx) return;
        ctx.sceneState.selectArm(ctx.arm);
        if (ctx.sceneState.loadState !== 'ready') {
          ctx.sceneState.applyPreset('pca');
          return;
        }
        const rect = stageEl.getBoundingClientRect();
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        ctx.sceneState.handleDoubleClickAt(ctx.arm, mx, my, Math.max(1, rect.width), Math.max(1, rect.height));
      });

      stageEl.addEventListener('wheel', ev => {
        const ctx = getTargetContext();
        if (!ctx || ctx.sceneState.loadState !== 'ready') return;
        ev.preventDefault();
        ctx.sceneState.selectArm(ctx.arm);
        const normDelta = ev.deltaMode === 1 ? ev.deltaY * 18 : (ev.deltaMode === 2 ? ev.deltaY * 120 : ev.deltaY);
        if (ev.altKey && !ev.ctrlKey) {
          const notch = clamp(-normDelta / 120, -2.0, 2.0);
          ctx.sceneState.setPointSize(Math.round(ctx.sceneState.pointSize * Math.pow(1.2, notch) * 10) / 10);
          return;
        }
        const rect = stageEl.getBoundingClientRect();
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        const gain = ev.ctrlKey ? 0.0075 : 0.0021;
        const factor = Math.exp(-clamp(normDelta, -240, 240) * gain);
        ctx.sceneState.zoomAtCursor(ctx.arm, factor, mx, my, Math.max(1, rect.width), Math.max(1, rect.height));
      }, { passive: false });

      stageEl.addEventListener('pointerdown', ev => {
        const ctx = getTargetContext();
        if (!ctx) return;
        ctx.sceneState.selectArm(ctx.arm);
        if (ctx.sceneState.loadState === 'idle') {
          ctx.sceneState.ensureLoaded();
        }
        try { stageEl.setPointerCapture(ev.pointerId); } catch {}
        pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

        if (pointers.size === 2) {
          const pts = Array.from(pointers.values());
          pinchPrev = {
            dist: Math.max(8, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
            cx: (pts[0].x + pts[1].x) * 0.5,
            cy: (pts[0].y + pts[1].y) * 0.5
          };
          activeDrag = null;
          return;
        }

        const forcePan = ev.button === 1 || ev.button === 2 || ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey;
        const mode = forcePan ? 'pan' : ctx.sceneState.dragMode;
        if (mode === 'rotate' && ctx.sceneState.loadState === 'ready') {
          const rect = stageEl.getBoundingClientRect();
          ctx.sceneState.ensureRotationAnchorDepth(ctx.arm, Math.max(1, rect.width) / Math.max(1, rect.height));
        }
        activeDrag = {
          pointerId: ev.pointerId,
          mode,
          lastX: ev.clientX,
          lastY: ev.clientY
        };
        stageEl.classList.add(mode === 'pan' ? 'is-pan-dragging' : 'is-dragging');
      });

      stageEl.addEventListener('pointermove', ev => {
        if (!pointers.has(ev.pointerId)) return;
        pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        const ctx = getTargetContext();
        if (!ctx || ctx.sceneState.loadState !== 'ready') return;

        if (pointers.size === 2 && pinchPrev) {
          const pts = Array.from(pointers.values());
          const dist = Math.max(8, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
          const cx = (pts[0].x + pts[1].x) * 0.5;
          const cy = (pts[0].y + pts[1].y) * 0.5;
          const rect = stageEl.getBoundingClientRect();
          const factor = dist / pinchPrev.dist;
          ctx.sceneState.panByPixels(ctx.arm, cx - pinchPrev.cx, cy - pinchPrev.cy, Math.max(1, rect.height));
          ctx.sceneState.zoomAtCursor(ctx.arm, factor, cx - rect.left, cy - rect.top, Math.max(1, rect.width), Math.max(1, rect.height));
          pinchPrev = { dist, cx, cy };
          return;
        }

        if (!activeDrag || activeDrag.pointerId !== ev.pointerId) return;
        const prevClientX = activeDrag.lastX;
        const prevClientY = activeDrag.lastY;
        const dx = ev.clientX - prevClientX;
        const dy = ev.clientY - prevClientY;
        activeDrag.lastX = ev.clientX;
        activeDrag.lastY = ev.clientY;
        if (dx === 0 && dy === 0) return;

        const rect = stageEl.getBoundingClientRect();
        const cssW = Math.max(1, rect.width);
        const cssH = Math.max(1, rect.height);
        if (activeDrag.mode === 'pan') {
          ctx.sceneState.panByPixels(ctx.arm, dx, dy, cssH);
        } else {
          ctx.sceneState.orbitTrackball(
            ctx.arm,
            prevClientX - rect.left,
            prevClientY - rect.top,
            ev.clientX - rect.left,
            ev.clientY - rect.top,
            cssW,
            cssH
          );
        }
      });

      function endPointer(ev) {
        pointers.delete(ev.pointerId);
        if (pointers.size < 2) pinchPrev = null;
        if (activeDrag && activeDrag.pointerId === ev.pointerId) {
          activeDrag = null;
          stageEl.classList.remove('is-dragging', 'is-pan-dragging');
        }
      }
      stageEl.addEventListener('pointerup', endPointer);
      stageEl.addEventListener('pointercancel', endPointer);

      stageEl.addEventListener('dragstart', ev => {
        ev.preventDefault();
      });
      stageEl.addEventListener('dragover', ev => {
        const types = Array.from(ev.dataTransfer?.types || []);
        if (!types.includes('Files')) return;
        ev.preventDefault();
        stageEl.classList.add('is-drop-target');
      });
      stageEl.addEventListener('dragleave', () => {
        stageEl.classList.remove('is-drop-target');
      });
      stageEl.addEventListener('drop', ev => {
        const file = ev.dataTransfer?.files?.[0];
        if (!file || !/\.ply$/i.test(file.name || '')) {
          stageEl.classList.remove('is-drop-target');
          return;
        }
        ev.preventDefault();
        stageEl.classList.remove('is-drop-target');
        const ctx = getTargetContext();
        if (ctx) {
          ctx.sceneState.selectArm(ctx.arm);
          ctx.sceneState.loadCustomPlyFile(ctx.arm, file);
        }
      });
    }

    const sceneStates = new Map();

    function createSceneState(detailsEl) {
      const sceneKey = detailsEl.dataset.cloud3dScene || '';
      const srcUrl = detailsEl.dataset.cloud3dSrc || '';
      const toolbarSlot = detailsEl.querySelector('.v220-ply-toolbar-slot');
      const cardEls = Array.from(detailsEl.querySelectorAll('figure.v220-cloud-card[data-cloud-arm]'));

      const cards = cardEls.map(fig => ({
        arm: fig.dataset.cloudArm || '',
        plyHref: fig.dataset.plyHref || '',
        title: fig.dataset.cloudTitle || sceneKey,
        pointsStr: fig.dataset.cloudPoints || '',
        fig,
        stage: fig.querySelector('.v220-cloud-stage'),
        poster: fig.querySelector('.v220-cloud-poster'),
        canvas: fig.querySelector('.v220-cloud-canvas'),
        badge: fig.querySelector('.v220-cloud-badge'),
        expandBtn: fig.querySelector('[data-ply-expand]')
      }));

      const defaultColorMode = /^kitti\//i.test(sceneKey) ? 1 : 0;
      const isTopViewDefault = TOP_VIEW_DS_RE.test(sceneKey);
      const defaultShowCams = !/^onedsfm\//i.test(sceneKey);
      const initDefView = { yaw_deg: 0, pitch_deg: isTopViewDefault ? 90 : 6, zoom: DEFAULT_ZOOM, radius: 1.0 };
      const state = {
        sceneKey,
        srcUrl,
        detailsEl,
        toolbarSlot,
        cards,
        loadState: 'idle',
        pack: null,
        focusRadius: 1.0,
        defaultView: initDefView,
        models: new Map(),
        sharedCam: makeDefaultCam(initDefView),
        perArmCams: new Map(),
        syncCards: true,
        activeArm: cards[0]?.arm || '',
        dragMode: 'rotate',
        pointSize: 1.8,
        projMode: 'ortho',
        colorMode: defaultColorMode,
        showCams: defaultShowCams,
        lightBg: false,
        rafId: 0,

        getCam(arm) {
          if (this.syncCards) return this.sharedCam;
          if (!this.perArmCams.has(arm)) {
            this.perArmCams.set(arm, cloneCam(this.sharedCam));
          }
          return this.perArmCams.get(arm);
        },

        getActiveCam() {
          return this.getCam(this.activeArm);
        },

        selectArm(arm) {
          if (!arm || this.activeArm === arm) return;
          this.activeArm = arm;
          this.cards.forEach(c => c.fig.classList.toggle('is-selected-card', c.arm === arm));
          this.syncToolbarUi();
          if (modalCtx && modalCtx.sceneState === this) {
            modalCtx.arm = arm;
            syncModalHeaderAndTabs();
            this.scheduleRender();
          }
        },

        resolveAnchorModel(arm) {
          const m = this.models.get(arm);
          if (m && m.count > 0) return m;
          if (this.pack && this.pack.ref_arm) {
            const refM = this.models.get(this.pack.ref_arm);
            if (refM && refM.count > 0) return refM;
          }
          for (const cand of this.models.values()) {
            if (cand && cand.count > 0) return cand;
          }
          return null;
        },

        ensureRotationAnchorDepth(arm, cssAspect = 16 / 9) {
          const cam = this.getCam(arm);
          if (!cam.needsDepthReanchor) return;
          const model = this.resolveAnchorModel(arm);
          if (!model || !model.count) {
            cam.needsDepthReanchor = false;
            return;
          }
          const b = cameraBasis(cam);
          const rx = b.right[0], ry = b.right[1], rz = b.right[2];
          const ux = b.up[0], uy = b.up[1], uz = b.up[2];
          const fx = b.fwd[0], fy = b.fwd[1], fz = b.fwd[2];
          const tx = cam.target[0], ty = cam.target[1], tz = cam.target[2];
          const halfH = Math.max(this.focusRadius / (0.90 * cam.zoom), 1e-6);
          const aspect = Math.max(0.25, Number(cssAspect) || (16 / 9));
          const isPersp = this.projMode === 'persp';
          const fovScale = 1.0 / Math.tan(deg2rad(19));
          const camDist = halfH * fovScale;
          const near = Math.max(this.focusRadius * 0.004, camDist * 0.012);

          const pos = model.pos;
          const n = model.count;
          const step = Math.max(1, (n / 6000) | 0);
          const inner = [];
          const mid = [];
          const outer = [];
          for (let i = 0; i < n; i += step) {
            const i3 = i * 3;
            const px0 = pos[i3] - tx;
            const py0 = pos[i3 + 1] - ty;
            const pz0 = pos[i3 + 2] - tz;
            const vx = px0 * rx + py0 * ry + pz0 * rz;
            const vy = px0 * ux + py0 * uy + pz0 * uz;
            const vz = px0 * fx + py0 * fy + pz0 * fz;
            let ndcX, ndcY;
            if (!isPersp) {
              ndcX = vx / (halfH * aspect);
              ndcY = vy / halfH;
            } else {
              const d = camDist - vz;
              if (d <= near) continue;
              ndcX = (vx * fovScale) / (aspect * d);
              ndcY = (vy * fovScale) / d;
            }
            const ax = Math.abs(ndcX);
            const ay = Math.abs(ndcY);
            if (ax > 1.02 || ay > 1.02) continue;
            outer.push(vz);
            if (ax <= 0.72 && ay <= 0.72) {
              mid.push(vz);
              if (ax <= 0.36 && ay <= 0.36) inner.push(vz);
            }
          }
          const pool = inner.length >= 10 ? inner : (mid.length >= 10 ? mid : outer);
          if (pool.length >= 3) {
            pool.sort((a, c) => a - c);
            let dz = pool[pool.length >> 1];
            if (isPersp) {
              const minDist = Math.max(near * 2.5, camDist * 0.12);
              dz = Math.min(dz, camDist - minDist);
            }
            if (Number.isFinite(dz) && Math.abs(dz) > 1e-7) {
              cam.target[0] += dz * fx;
              cam.target[1] += dz * fy;
              cam.target[2] += dz * fz;
              if (isPersp && camDist > 1e-6) {
                const newDist = Math.max(camDist - dz, near * 2.5);
                cam.zoom = clamp(cam.zoom * (camDist / newDist), MIN_ZOOM, MAX_ZOOM);
                this.syncToolbarUi();
              }
            }
          }
          cam.needsDepthReanchor = false;
        },

        pickVisiblePointAt(arm, mx, my, cssW, cssH) {
          const model = this.resolveAnchorModel(arm);
          if (!model || !model.count) return null;
          const cam = this.getCam(arm);
          const b = cameraBasis(cam);
          const rx = b.right[0], ry = b.right[1], rz = b.right[2];
          const ux = b.up[0], uy = b.up[1], uz = b.up[2];
          const fx = b.fwd[0], fy = b.fwd[1], fz = b.fwd[2];
          const tx = cam.target[0], ty = cam.target[1], tz = cam.target[2];
          const halfH = Math.max(this.focusRadius / (0.90 * cam.zoom), 1e-6);
          const aspect = cssW / Math.max(1, cssH);
          const isPersp = this.projMode === 'persp';
          const fovScale = 1.0 / Math.tan(deg2rad(19));
          const camDist = halfH * fovScale;
          const near = Math.max(this.focusRadius * 0.004, camDist * 0.012, 1e-6);

          const pos = model.pos;
          const n = model.count;
          const tightR2 = 10 * 10;
          const wideR2 = 22 * 22;
          let bestTightIdx = -1, bestTightVz = -1e30;
          let bestWideIdx = -1, bestWideVz = -1e30;
          for (let i = 0; i < n; i++) {
            const i3 = i * 3;
            const px0 = pos[i3] - tx;
            const py0 = pos[i3 + 1] - ty;
            const pz0 = pos[i3 + 2] - tz;
            const vx = px0 * rx + py0 * ry + pz0 * rz;
            const vy = px0 * ux + py0 * uy + pz0 * uz;
            const vz = px0 * fx + py0 * fy + pz0 * fz;
            let ndcX, ndcY;
            if (!isPersp) {
              ndcX = vx / (halfH * aspect);
              ndcY = vy / halfH;
            } else {
              const d = camDist - vz;
              if (d <= near) continue;
              ndcX = (vx * fovScale) / (aspect * d);
              ndcY = (vy * fovScale) / d;
            }
            if (ndcX < -1.08 || ndcX > 1.08 || ndcY < -1.08 || ndcY > 1.08) continue;
            const sx = (ndcX * 0.5 + 0.5) * cssW;
            const sy = (0.5 - ndcY * 0.5) * cssH;
            const d2 = (sx - mx) * (sx - mx) + (sy - my) * (sy - my);
            if (d2 <= tightR2) {
              if (vz > bestTightVz) {
                bestTightVz = vz;
                bestTightIdx = i3;
              }
            } else if (d2 <= wideR2) {
              if (vz > bestWideVz) {
                bestWideVz = vz;
                bestWideIdx = i3;
              }
            }
          }
          const hit = bestTightIdx >= 0 ? bestTightIdx : bestWideIdx;
          if (hit < 0) return null;
          return [pos[hit], pos[hit + 1], pos[hit + 2]];
        },

        handleDoubleClickAt(arm, mx, my, cssW, cssH) {
          const hit = this.pickVisiblePointAt(arm, mx, my, cssW, cssH);
          if (!hit) {
            this.applyPreset('pca');
            return;
          }
          const cam = this.getCam(arm);
          cam.target = [hit[0], hit[1], hit[2]];
          cam.zoom = clamp(cam.zoom * 1.25, MIN_ZOOM, MAX_ZOOM);
          cam.needsDepthReanchor = false;
          this.syncToolbarUi();
          this.scheduleRender();
        },

        orbitTrackball(arm, prevX, prevY, currX, currY, cssW, cssH) {
          const cam = this.getCam(arm);
          const p1 = projectToTrackball(prevX, prevY, cssW, cssH);
          const p2 = projectToTrackball(currX, currY, cssW, cssH);
          const ax = p1[1] * p2[2] - p1[2] * p2[1];
          const ay = p1[2] * p2[0] - p1[0] * p2[2];
          const az = p1[0] * p2[1] - p1[1] * p2[0];
          const axisLen = Math.hypot(ax, ay, az);
          if (axisLen <= 1e-6) return;
          const dot = clamp(p1[0] * p2[0] + p1[1] * p2[1] + p1[2] * p2[2], -1.0, 1.0);
          const angle = Math.acos(dot);
          const deltaQ = quatFromAxisAngleRad(ax, ay, az, angle);
          cam.quat = quatMul(deltaQ, cam.quat);
          this.scheduleRender();
        },

        panByPixels(arm, dx, dy, cssH) {
          const cam = this.getCam(arm);
          const halfH = Math.max(this.focusRadius / (0.90 * cam.zoom), 1e-6);
          const worldPerPx = (2 * halfH) / Math.max(1, cssH);
          const b = cameraBasis(cam);
          const sx = dx * worldPerPx;
          const sy = dy * worldPerPx;
          cam.target[0] -= sx * b.right[0] - sy * b.up[0];
          cam.target[1] -= sx * b.right[1] - sy * b.up[1];
          cam.target[2] -= sx * b.right[2] - sy * b.up[2];
          cam.needsDepthReanchor = true;
          this.scheduleRender();
        },

        zoomAtCursor(arm, factor, mx, my, cssW, cssH) {
          const cam = this.getCam(arm);
          const oldZoom = cam.zoom;
          const newZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM);
          if (Math.abs(newZoom - oldZoom) < 1e-6) return;
          const aspect = cssW / Math.max(1, cssH);
          const nx = ((mx / Math.max(1, cssW)) * 2 - 1) * aspect;
          const ny = 1 - (my / Math.max(1, cssH)) * 2;
          const oldHalfH = this.focusRadius / (0.90 * oldZoom);
          const newHalfH = this.focusRadius / (0.90 * newZoom);
          const dHalf = oldHalfH - newHalfH;
          const b = cameraBasis(cam);
          cam.target[0] += nx * dHalf * b.right[0] + ny * dHalf * b.up[0];
          cam.target[1] += nx * dHalf * b.right[1] + ny * dHalf * b.up[1];
          cam.target[2] += nx * dHalf * b.right[2] + ny * dHalf * b.up[2];
          cam.zoom = newZoom;
          cam.needsDepthReanchor = true;
          this.syncToolbarUi();
          this.scheduleRender();
        },

        stepZoom(factor) {
          const cam = this.getActiveCam();
          cam.zoom = clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
          if (cam.zoom > 1.25) cam.needsDepthReanchor = true;
          this.syncToolbarUi();
          this.scheduleRender();
        },

        applyPreset(kind) {
          if (kind === 'front' || kind === 'top' || kind === 'side') {
            this.ensureRotationAnchorDepth(this.activeArm);
          }
          const applyTo = cam => {
            if (kind === 'pca') {
              const def = makeDefaultCam(this.defaultView);
              cam.quat = def.quat;
              cam.zoom = def.zoom;
              cam.target = [0, 0, 0];
              cam.flipped = false;
              cam.needsDepthReanchor = false;
            } else if (kind === 'front') {
              cam.quat = quatFromYawPitchDeg(0, 0);
              cam.flipped = false;
            } else if (kind === 'top') {
              cam.quat = quatFromYawPitchDeg(0, 90);
              cam.flipped = false;
            } else if (kind === 'side') {
              cam.quat = quatFromYawPitchDeg(90, 0);
              cam.flipped = false;
            } else if (kind === 'flip-up') {
              cam.quat = quatMul([0, 0, 1, 0], cam.quat);
              cam.flipped = !cam.flipped;
            }
          };
          if (this.syncCards) {
            applyTo(this.sharedCam);
          } else {
            applyTo(this.getActiveCam());
          }
          this.syncToolbarUi();
          this.scheduleRender();
        },

        setPointSize(val) {
          this.pointSize = clamp(Number(val) || 1.8, 0.6, 10.0);
          this.syncToolbarUi();
          this.scheduleRender();
        },

        updateCardBadges() {
          this.cards.forEach(c => {
            if (!c.badge) return;
            const m = this.models.get(c.arm);
            if (!m) return;
            c.badge.hidden = false;
            if (m.sourceKind === 'custom') {
              c.badge.textContent = T.customBadge(m.customName || 'local.ply', m.count);
            } else if (m.sourceKind === 'raw') {
              c.badge.textContent = T.rawBadge(m.count, m.totalPoints);
            } else {
              c.badge.textContent = T.packBadge(m.count, m.totalPoints, '');
            }
          });
          if (modalCtx && modalCtx.sceneState === this) syncModalHeaderAndTabs();
        },

        async streamFullHttpPly() {
          if (this.loadState !== 'ready') await this.ensureLoaded();
          if (this.loadState !== 'ready') return;
          const targets = this.syncCards ? this.cards : this.cards.filter(c => c.arm === this.activeArm);
          await Promise.all(targets.map(async c => {
            if (!c.plyHref) return;
            const m = this.models.get(c.arm);
            if (!m || m.sourceKind === 'raw') return;
            if (c.badge) {
              c.badge.hidden = false;
              c.badge.textContent = T.loadingRaw;
            }
            try {
              const resp = await window.fetch(c.plyHref);
              if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
              const buf = await resp.arrayBuffer();
              const parsed = parseRawPlyArrayBuffer(buf, m.affine3x4, this.focusRadius);
              m.pos = parsed.pos;
              m.rgb = parsed.rgb;
              m.elev = parsed.elev;
              m.count = parsed.count;
              m.totalPoints = parsed.totalPoints;
              m.maxRadius = parsed.maxRadius;
              m.sourceKind = 'raw';
              m.gpuDirty = true;
            } catch {
              /* keep existing pack cloud on fetch failure */
            }
          }));
          this.updateCardBadges();
          this.scheduleRender();
        },

        async loadCustomPlyFile(arm, file) {
          if (this.loadState === 'idle') await this.ensureLoaded();
          const targetArm = arm || this.activeArm || this.cards[0]?.arm;
          if (!targetArm) return;
          try {
            const buf = await file.arrayBuffer();
            const parsed = parseRawPlyArrayBuffer(buf, null, this.focusRadius);
            let m = this.models.get(targetArm);
            if (!m) {
              m = {
                arm: targetArm,
                label: file.name,
                affine3x4: null,
                camGeom: null,
                gpu: null
              };
              this.models.set(targetArm, m);
            }
            m.pos = parsed.pos;
            m.rgb = parsed.rgb;
            m.elev = parsed.elev;
            m.count = parsed.count;
            m.totalPoints = parsed.totalPoints;
            m.maxRadius = parsed.maxRadius;
            m.sourceKind = 'custom';
            m.customName = file.name;
            m.gpuDirty = true;
            this.loadState = 'ready';
            this.cards.forEach(c => {
              if (c.arm === targetArm && c.canvas) {
                c.canvas.hidden = false;
                if (c.poster) c.poster.hidden = true;
              }
            });
            this.updateCardBadges();
            this.scheduleRender();
          } catch (err) {
            const card = this.cards.find(c => c.arm === targetArm);
            if (card?.badge) {
              card.badge.hidden = false;
              card.badge.textContent = `PLY Error: ${err.message || err}`;
              const existing = this.models.get(targetArm);
              if (existing && existing.count > 0) {
                window.setTimeout(() => this.updateCardBadges(), 4000);
              }
            }
          }
        },

        handleToolbarAction(act, val) {
          switch (act) {
            case 'mode-rotate':
              this.dragMode = 'rotate';
              this.syncStageClasses();
              this.syncToolbarUi();
              break;
            case 'mode-pan':
              this.dragMode = 'pan';
              this.syncStageClasses();
              this.syncToolbarUi();
              break;
            case 'zoom-in':
              this.stepZoom(1.24);
              break;
            case 'zoom-out':
              this.stepZoom(1 / 1.24);
              break;
            case 'zoom-reset': {
              const cam = this.getActiveCam();
              cam.zoom = Number(this.defaultView.zoom) || DEFAULT_ZOOM;
              this.syncToolbarUi();
              this.scheduleRender();
              break;
            }
            case 'pt-dec':
              this.setPointSize(Math.round((this.pointSize - 0.4) * 10) / 10);
              break;
            case 'pt-inc':
              this.setPointSize(Math.round((this.pointSize + 0.4) * 10) / 10);
              break;
            case 'pt-slider':
              this.setPointSize(parseFloat(val));
              break;
            case 'preset-pca':
              this.applyPreset('pca');
              break;
            case 'preset-front':
              this.applyPreset('front');
              break;
            case 'preset-top':
              this.applyPreset('top');
              break;
            case 'preset-side':
              this.applyPreset('side');
              break;
            case 'flip-up':
              this.applyPreset('flip-up');
              break;
            case 'toggle-sync':
              if (this.syncCards) {
                this.syncCards = false;
                this.cards.forEach(c => this.perArmCams.set(c.arm, cloneCam(this.sharedCam)));
              } else {
                const ref = cloneCam(this.getActiveCam());
                this.sharedCam = ref;
                this.syncCards = true;
              }
              this.syncToolbarUi();
              this.scheduleRender();
              break;
            case 'toggle-proj':
              this.projMode = this.projMode === 'ortho' ? 'persp' : 'ortho';
              this.syncToolbarUi();
              this.scheduleRender();
              break;
            case 'cycle-color':
              this.colorMode = (this.colorMode + 1) % 3;
              this.syncToolbarUi();
              this.scheduleRender();
              break;
            case 'toggle-cams':
              this.showCams = !this.showCams;
              this.syncToolbarUi();
              this.scheduleRender();
              break;
            case 'toggle-bg':
              this.lightBg = !this.lightBg;
              this.syncStageClasses();
              this.syncToolbarUi();
              this.scheduleRender();
              break;
            case 'load-http-ply':
              this.streamFullHttpPly();
              break;
            case 'load-local-ply':
              pendingLocalPlyHandler = file => this.loadCustomPlyFile(this.activeArm, file);
              hiddenFileInput.click();
              break;
          }
        },

        bindToolbarContainer(container, isModal) {
          if (!container) return;
          container.innerHTML = buildToolbarHtml(this, isModal);
          container.querySelectorAll('[data-ply-act]').forEach(el => {
            const act = el.dataset.plyAct;
            if (act === 'pt-slider') {
              el.addEventListener('input', () => this.handleToolbarAction('pt-slider', el.value));
            } else {
              el.addEventListener('click', () => this.handleToolbarAction(act));
            }
          });
        },

        syncStageClasses() {
          const applyStage = stg => {
            if (!stg) return;
            stg.classList.toggle('is-pan-mode', this.dragMode === 'pan');
            stg.classList.toggle('is-light-bg', this.lightBg);
          };
          this.cards.forEach(c => applyStage(c.stage));
          if (modalCtx && modalCtx.sceneState === this) applyStage(modalStageEl);
        },

        syncToolbarUi() {
          const updateBar = container => {
            if (!container) return;
            const bar = container.querySelector('.v220-ply-toolbar');
            if (!bar) return;
            const cam = this.getActiveCam();
            const setPressed = (act, flag) => {
              const btn = bar.querySelector(`[data-ply-act="${act}"]`);
              if (btn) btn.setAttribute('aria-pressed', String(Boolean(flag)));
            };
            setPressed('mode-rotate', this.dragMode === 'rotate');
            setPressed('mode-pan', this.dragMode === 'pan');
            setPressed('flip-up', cam.flipped);
            setPressed('toggle-sync', this.syncCards);
            setPressed('toggle-proj', this.projMode === 'persp');
            setPressed('toggle-cams', this.showCams);
            setPressed('toggle-bg', this.lightBg);

            const zoomEl = bar.querySelector('[data-role="zoom-readout"]');
            if (zoomEl) zoomEl.textContent = formatZoomPct(cam.zoom);

            const slider = bar.querySelector('[data-ply-act="pt-slider"]');
            if (slider && document.activeElement !== slider) slider.value = this.pointSize.toFixed(1);
            const ptEl = bar.querySelector('[data-role="pt-readout"]');
            if (ptEl) ptEl.textContent = `${this.pointSize.toFixed(1)}px`;

            const projBtn = bar.querySelector('[data-ply-act="toggle-proj"]');
            if (projBtn) projBtn.textContent = this.projMode === 'persp' ? T.projPersp : T.projOrtho;

            const colBtn = bar.querySelector('[data-ply-act="cycle-color"]');
            if (colBtn) colBtn.textContent = T.colorModes[this.colorMode] || T.colorModes[0];

            const bgBtn = bar.querySelector('[data-ply-act="toggle-bg"]');
            if (bgBtn) bgBtn.textContent = this.lightBg ? T.bgLight : T.bgDark;
          };
          updateBar(this.toolbarSlot);
          if (modalCtx && modalCtx.sceneState === this) updateBar(modalToolbarSlot);
        },

        scheduleRender() {
          if (this.rafId) return;
          this.rafId = window.requestAnimationFrame(() => {
            this.rafId = 0;
            this.renderNow();
          });
        },

        renderNow() {
          if (this.loadState !== 'ready') return;
          const opts = {
            focusRadius: this.focusRadius,
            pointSize: this.pointSize,
            projMode: this.projMode,
            colorMode: this.colorMode,
            showCams: this.showCams,
            lightBg: this.lightBg,
            dpr: 1
          };
          if (this.detailsEl.open && !this.detailsEl.closest('.bench-dataset')?.hidden && !this.detailsEl.closest('.bench-scene')?.hidden) {
            this.cards.forEach(c => {
              const m = this.models.get(c.arm);
              if (!m || !c.canvas) return;
              renderer.renderToCanvas(c.canvas, m, this.getCam(c.arm), opts);
            });
          }
          if (modalCtx && modalCtx.sceneState === this && modalEl && !modalEl.hidden && modalCanvasEl) {
            const m = this.models.get(modalCtx.arm);
            if (m) {
              renderer.renderToCanvas(modalCanvasEl, m, this.getCam(modalCtx.arm), {
                ...opts,
                pointSize: Math.min(12.0, this.pointSize * 1.18)
              });
            }
          }
        },

        async ensureLoaded() {
          if (this.loadState === 'ready' || this.loadState === 'loading') return this.loadPromise;
          this.loadState = 'loading';
          this.cards.forEach(c => {
            if (c.badge) {
              c.badge.hidden = false;
              c.badge.textContent = T.loadingPack;
            }
          });
          this.loadPromise = loadScenePackScript(this.sceneKey, this.srcUrl)
            .then(pack => {
              this.pack = pack;
              const rawDef = pack.default_view || {};
              const forceTop = TOP_VIEW_DS_RE.test(this.sceneKey);
              this.defaultView = {
                yaw_deg: forceTop ? 0 : (Number(rawDef.yaw_deg) || 0),
                pitch_deg: forceTop ? 90 : (rawDef.pitch_deg != null ? (Number(rawDef.pitch_deg) || 0) : 6),
                zoom: DEFAULT_ZOOM,
                radius: Number(rawDef.radius) || 1.0
              };
              this.focusRadius = Math.max(Number(this.defaultView.radius) || 1.0, 1e-4);
              this.sharedCam = makeDefaultCam(this.defaultView);
              const armsObj = pack.arms || {};
              Object.keys(armsObj).forEach(armKey => {
                const model = decodePackArm(armKey, armsObj[armKey], this.focusRadius);
                this.models.set(armKey, model);
              });
              this.loadState = 'ready';
              this.bindToolbarContainer(this.toolbarSlot, false);
              this.syncStageClasses();
              this.cards.forEach(c => {
                const m = this.models.get(c.arm);
                if (m && c.canvas) {
                  c.canvas.hidden = false;
                  if (c.poster) c.poster.hidden = true;
                }
                c.fig.classList.toggle('is-selected-card', c.arm === this.activeArm);
              });
              this.updateCardBadges();
              if (modalCtx && modalCtx.sceneState === this) {
                this.bindToolbarContainer(modalToolbarSlot, true);
                syncModalHeaderAndTabs();
              }
              this.renderNow();
            })
            .catch(() => {
              this.loadState = 'error';
              this.cards.forEach(c => {
                if (c.badge) {
                  c.badge.hidden = false;
                  c.badge.textContent = T.loadErr;
                }
              });
            });
          return this.loadPromise;
        }
      };

      cards.forEach(c => {
        if (c.stage) {
          wireStagePointerInteractions(c.stage, () => ({ sceneState: state, arm: c.arm }));
        }
        if (c.expandBtn) {
          c.expandBtn.addEventListener('click', ev => {
            ev.preventDefault();
            ev.stopPropagation();
            openModal(state, c.arm);
          });
        }
      });

      detailsEl.addEventListener('toggle', () => {
        if (detailsEl.open) {
          if (state.loadState === 'idle') state.ensureLoaded();
          else if (state.loadState === 'ready') state.scheduleRender();
        }
      });
      return state;
    }

    function syncModalHeaderAndTabs() {
      if (!modalCtx || !modalEl) return;
      const { sceneState, arm } = modalCtx;
      const card = sceneState.cards.find(c => c.arm === arm) || sceneState.cards[0];
      const model = sceneState.models.get(arm);
      if (modalTitleEl) modalTitleEl.textContent = card ? card.title : `${sceneState.sceneKey} · ${arm}`;
      if (modalSubEl) {
        if (model) {
          const camCount = model.camGeom ? model.camGeom.centerCount : 0;
          modalSubEl.textContent = isZh
            ? `已载入 ${model.count.toLocaleString()} / ${model.totalPoints.toLocaleString()} 三维点${camCount ? ` · ${camCount} 相机位姿` : ''} · 正立共享 PCA 坐标系`
            : `${model.count.toLocaleString()} / ${model.totalPoints.toLocaleString()} 3D points${camCount ? ` · ${camCount} camera poses` : ''} · Upright Shared-PCA Frame`;
        } else {
          modalSubEl.textContent = T.loadingPack;
        }
      }
      if (modalTabsEl) {
        modalTabsEl.innerHTML = sceneState.cards.map((c, idx) => {
          const shortTitle = (c.title.split(' · ')[1] || c.arm);
          const activeCls = c.arm === arm ? ' is-active' : '';
          return `<button type="button" class="v220-ply-modal-tab${activeCls}" data-modal-arm="${escHtml(c.arm)}">` +
            `<span>${idx + 1}. ${escHtml(shortTitle)}</span></button>`;
        }).join('');
        modalTabsEl.querySelectorAll('[data-modal-arm]').forEach(btn => {
          btn.addEventListener('click', () => {
            const nextArm = btn.dataset.modalArm || '';
            if (!nextArm) return;
            sceneState.selectArm(nextArm);
          });
        });
      }
      if (modalHintEl) modalHintEl.textContent = T.modalHint;
    }

    function openModal(sceneState, arm) {
      if (!modalEl) return;
      const targetArm = arm || sceneState.activeArm || sceneState.cards[0]?.arm || '';
      modalCtx = { sceneState, arm: targetArm };
      sceneState.activeArm = targetArm;
      modalEl.hidden = false;
      sceneState.syncStageClasses();
      sceneState.bindToolbarContainer(modalToolbarSlot, true);
      syncModalHeaderAndTabs();
      if (sceneState.loadState === 'idle') {
        sceneState.ensureLoaded();
      } else {
        sceneState.scheduleRender();
      }
    }

    function closeModal() {
      if (!modalEl || modalEl.hidden) return;
      modalEl.hidden = true;
      modalCtx = null;
    }

    if (modalEl) {
      modalEl.querySelectorAll('[data-ply-modal-close]').forEach(btn => {
        btn.addEventListener('click', closeModal);
      });
      if (modalStageEl) {
        wireStagePointerInteractions(modalStageEl, () => modalCtx);
      }
      document.addEventListener('keydown', ev => {
        if (!modalEl || modalEl.hidden || !modalCtx) return;
        if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
        const st = modalCtx.sceneState;
        if (ev.key === 'Escape') {
          ev.preventDefault();
          closeModal();
        } else if (ev.key === '+' || ev.key === '=') {
          ev.preventDefault();
          st.stepZoom(1.2);
        } else if (ev.key === '-' || ev.key === '_') {
          ev.preventDefault();
          st.stepZoom(1 / 1.2);
        } else if (ev.key === '[') {
          ev.preventDefault();
          st.handleToolbarAction('pt-dec');
        } else if (ev.key === ']') {
          ev.preventDefault();
          st.handleToolbarAction('pt-inc');
        } else if (ev.key === 'r' || ev.key === 'R') {
          ev.preventDefault();
          st.applyPreset('pca');
        } else if (ev.key === 'f' || ev.key === 'F') {
          ev.preventDefault();
          st.applyPreset('flip-up');
        } else if (ev.key === 'c' || ev.key === 'C') {
          ev.preventDefault();
          st.handleToolbarAction('toggle-cams');
        } else if (ev.key >= '1' && ev.key <= '9') {
          const idx = parseInt(ev.key, 10) - 1;
          if (st.cards[idx]) {
            ev.preventDefault();
            st.selectArm(st.cards[idx].arm);
          }
        }
      });
    }

    const isCloudVisible = det => Boolean(
      det && det.open && !det.closest('.bench-dataset')?.hidden && !det.closest('.bench-scene')?.hidden
    );

    const io = 'IntersectionObserver' in window
      ? new IntersectionObserver(entries => {
          entries.forEach(entry => {
            if (!entry.isIntersecting || !isCloudVisible(entry.target)) return;
            const st = sceneStates.get(entry.target.dataset.cloud3dScene);
            if (!st) return;
            if (st.loadState === 'idle') st.ensureLoaded();
            else if (st.loadState === 'ready') st.scheduleRender();
          });
        }, { root: null, rootMargin: '900px 0px', threshold: 0.01 })
      : null;

    cloudDetails.forEach(det => {
      const st = createSceneState(det);
      sceneStates.set(st.sceneKey, st);
      if (io) io.observe(det);
    });

    syncV220VisibleClouds = () => {
      let visibleOrder = 0;
      const vh = window.innerHeight || 900;
      cloudDetails.forEach(det => {
        if (!isCloudVisible(det)) return;
        visibleOrder += 1;
        const st = sceneStates.get(det.dataset.cloud3dScene);
        if (!st) return;
        if (st.loadState === 'ready') {
          st.scheduleRender();
        } else if (st.loadState === 'idle') {
          const r = det.getBoundingClientRect();
          const nearViewport = r.height > 0 && r.bottom >= -400 && r.top <= vh + 900;
          if (nearViewport || visibleOrder <= 2 || !io) {
            st.ensureLoaded();
          }
        }
      });
    };

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => {
        sceneStates.forEach(st => {
          if (st.loadState === 'ready' && (st.detailsEl.open || (modalCtx && modalCtx.sceneState === st))) {
            st.scheduleRender();
          }
        });
      });
      ro.observe(root);
      if (modalStageEl) ro.observe(modalStageEl);
    } else {
      window.addEventListener('resize', () => {
        sceneStates.forEach(st => {
          if (st.loadState === 'ready') st.scheduleRender();
        });
      });
    }
  }

  function initV220SummaryPngExport(root) {
    if (!root.classList.contains('benchmark-v220')) return;
    const isZh = ((root.dataset.lang || document.documentElement.lang || 'zh').toLowerCase().startsWith('zh'));
    const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", Roboto, sans-serif';
    const buttons = Array.from(root.querySelectorAll('button[data-export-png]'));
    if (!buttons.length) return;

    function roundRectPath(ctx, x, y, w, h, r) {
      const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.lineTo(x + w - rr, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
      ctx.lineTo(x + w, y + h - rr);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      ctx.lineTo(x + rr, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
      ctx.lineTo(x, y + rr);
      ctx.quadraticCurveTo(x, y, x + rr, y);
      ctx.closePath();
    }

    function wrapText(ctx, text, maxW) {
      const clean = String(text || '').replace(/\s+/g, ' ').trim();
      if (!clean || maxW <= 20) return [];
      const lines = [];
      let cur = '';
      for (const ch of clean) {
        const next = cur + ch;
        if (ctx.measureText(next).width > maxW && cur) {
          if (ch === ' ') {
            lines.push(cur);
            cur = '';
            continue;
          }
          const sp = cur.lastIndexOf(' ');
          if (sp > cur.length * 0.45 && /[\x20-\x7e]/.test(ch)) {
            lines.push(cur.slice(0, sp));
            cur = cur.slice(sp + 1) + ch;
          } else {
            lines.push(cur);
            cur = ch;
          }
        } else {
          cur = next;
        }
      }
      if (cur) lines.push(cur);
      return lines;
    }

    function splitHeaderCell(th) {
      const small = th.querySelector('small');
      const sub = small ? small.textContent.replace(/\s+/g, ' ').trim() : '';
      const clone = th.cloneNode(true);
      clone.querySelectorAll('small').forEach(el => el.remove());
      const main = clone.textContent.replace(/\s+/g, ' ').trim();
      const align = th.classList.contains('col-right') ? 'right' : (th.classList.contains('col-left') ? 'left' : 'center');
      return { main, sub, align };
    }

    function parseMetricCell(td) {
      const clone = td.cloneNode(true);
      const subEl = clone.querySelector('small, .v220-num-sub');
      const sub = subEl ? subEl.textContent.replace(/\s+/g, ' ').trim() : '';
      if (subEl) subEl.remove();
      const ratioEl = td.querySelector('.v220-scene-ratio');
      const main = clone.textContent.replace(/\s+/g, ' ').trim();
      const isNa = td.classList.contains('is-na') || main === '—' || main === '-';
      const isWin = Boolean(td.querySelector('strong.v220-win, .v220-psd-cell.is-win'));
      const isPartial = Boolean(ratioEl && ratioEl.classList.contains('is-partial'));
      return { main, sub, isNa, isWin, isPartial };
    }

    function exportSummaryCardPng(card) {
      const table = card.querySelector('table.v220-overview-table');
      if (!table) throw new Error('Summary table missing');

      const title = (card.querySelector('.v220-summary-head h3, .v220-supp-head h3, h3')?.textContent || '').trim();
      const subtitle = (card.querySelector('.v220-summary-head p, .v220-supp-head p')?.textContent || '').trim();
      const footNote = (card.querySelector('.bench-method-note.is-compact')?.textContent || '').replace(/\s+/g, ' ').trim();
      const chips = Array.from(card.querySelectorAll('.v220-legend-items > span')).map(el => ({
        text: el.textContent.trim(),
        kind: el.classList.contains('is-pomvg') ? 'pomvg' : (el.classList.contains('is-baseline') ? 'baseline' : 'win')
      }));

      const headers = Array.from(table.querySelectorAll('thead th')).map(splitHeaderCell);
      const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
      const dsGroups = [];
      const rows = [];
      let curGroup = null;

      bodyRows.forEach(tr => {
        const dsTh = tr.querySelector('th.v220-ds-cell');
        if (dsTh) {
          curGroup = {
            name: (dsTh.querySelector('.v220-ds-name')?.textContent || '').trim(),
            count: (dsTh.querySelector('.v220-ds-count')?.textContent || '').trim(),
            type: (dsTh.querySelector('.v220-ds-type')?.textContent || '').trim(),
            isRefFree: dsTh.classList.contains('is-reffree'),
            rowStart: rows.length,
            rowCount: 0
          };
          dsGroups.push(curGroup);
        }
        const cells = Array.from(tr.children).filter(el => !el.classList.contains('v220-ds-cell'));
        const methodTd = cells[0];
        const methodMain = (methodTd?.querySelector('.bench-method-main')?.textContent || '').trim();
        const regimeTxt = (methodTd?.querySelector('.v220-regime-tag')?.textContent || '').trim();
        const regimeKind = methodTd?.querySelector('.v220-regime-tag')?.classList.contains('is-blind')
          ? 'blind'
          : (methodTd?.querySelector('.v220-regime-tag')?.classList.contains('is-exif') ? 'exif' : 'calib');
        const noteEl = methodTd?.querySelector('.v220-row-note');
        const noteTxt = noteEl ? noteEl.textContent.replace(/\s+/g, ' ').trim() : '';
        const noteWarn = Boolean(noteEl && noteEl.classList.contains('is-warn'));

        const timeTd = cells[cells.length - 1];
        const spTxt = (timeTd?.querySelector('.v220-speedup')?.textContent || '').trim();
        const tStrong = timeTd?.querySelector('strong.v220-win');
        const timeVal = (tStrong ? tStrong.textContent : (timeTd?.querySelector('span:not(.v220-speedup)')?.textContent || timeTd?.textContent || '')).trim();
        const metrics = cells.slice(1, -1).map(parseMetricCell);

        const rowObj = {
          isPomvg: tr.classList.contains('is-pomvg-row'),
          isBaseline: tr.classList.contains('is-baseline-row'),
          isGroupStart: tr.classList.contains('bench-ds-group-start'),
          isRegimeSplit: tr.classList.contains('bench-regime-split'),
          methodMain,
          regimeTxt,
          regimeKind,
          noteTxt,
          noteWarn,
          metrics,
          time: { spTxt, val: timeVal, isWin: Boolean(tStrong) }
        };
        rows.push(rowObj);
        if (curGroup) curGroup.rowCount += 1;
      });

      const mCanvas = document.createElement('canvas');
      const mCtx = mCanvas.getContext('2d');
      const colWidths = headers.map((h, ci) => {
        mCtx.font = `700 12px ${FONT}`;
        const w1 = mCtx.measureText(h.main).width;
        mCtx.font = `500 10.5px ${FONT}`;
        const w2 = h.sub ? mCtx.measureText(h.sub).width : 0;
        return Math.ceil(Math.max(w1, w2) + 34);
      });
      colWidths[0] = Math.max(colWidths[0], 190);
      dsGroups.forEach(g => {
        mCtx.font = `700 13px ${FONT}`;
        const nw = mCtx.measureText(`${g.name} →`).width + 28;
        mCtx.font = `600 10.5px ${FONT}`;
        const c1 = g.count ? mCtx.measureText(g.count).width + 12 : 0;
        mCtx.font = `700 10.5px ${FONT}`;
        const c2 = g.type ? mCtx.measureText(g.type).width + 12 : 0;
        const badgeRowW = 14 + c1 + (c2 ? 5 + c2 : 0) + 12;
        colWidths[0] = Math.max(colWidths[0], Math.ceil(Math.max(nw, badgeRowW)));
      });

      rows.forEach(r => {
        mCtx.font = `700 12.5px ${FONT}`;
        const mW = mCtx.measureText(r.methodMain).width;
        mCtx.font = `700 10.5px ${FONT}`;
        const regW = r.regimeTxt ? mCtx.measureText(r.regimeTxt).width + 18 : 0;
        const noteMinW = r.noteTxt ? 250 : 0;
        colWidths[1] = Math.max(colWidths[1], Math.ceil(Math.max(mW + regW + 40, noteMinW + 34)));

        r.metrics.forEach((cell, idx) => {
          const ci = idx + 2;
          if (ci >= colWidths.length - 1) return;
          mCtx.font = `${cell.isWin ? 700 : 600} 12px ${FONT}`;
          const mw = mCtx.measureText(cell.main).width;
          mCtx.font = `500 10.5px ${FONT}`;
          const sw = cell.sub ? mCtx.measureText(cell.sub).width : 0;
          colWidths[ci] = Math.max(colWidths[ci], Math.ceil(Math.max(mw, sw) + 34));
        });

        mCtx.font = `700 10.5px ${FONT}`;
        const spW = r.time.spTxt ? mCtx.measureText(r.time.spTxt).width + 20 : 0;
        mCtx.font = `${r.time.isWin ? 700 : 600} 12px ${FONT}`;
        const tvW = mCtx.measureText(r.time.val).width;
        colWidths[colWidths.length - 1] = Math.max(colWidths[colWidths.length - 1], Math.ceil(spW + tvW + 36));
      });

      const methodNoteMaxW = Math.max(210, colWidths[1] - 36);
      const rowHeights = rows.map(r => {
        let h = 44;
        if (r.noteTxt) {
          mCtx.font = `500 10.5px ${FONT}`;
          r.noteLines = wrapText(mCtx, r.noteTxt, methodNoteMaxW - 14);
          h += r.noteLines.length * 14 + 14;
        } else {
          r.noteLines = [];
        }
        return h;
      });
      dsGroups.forEach(g => {
        const minGroupH = 68;
        let sum = 0;
        for (let i = 0; i < g.rowCount; i += 1) sum += rowHeights[g.rowStart + i];
        if (sum < minGroupH && g.rowCount > 0) {
          const extra = Math.ceil((minGroupH - sum) / g.rowCount);
          for (let i = 0; i < g.rowCount; i += 1) rowHeights[g.rowStart + i] += extra;
        }
      });

      const tableW = colWidths.reduce((a, b) => a + b, 0);
      const cardPad = 28;
      const totalW = tableW + cardPad * 2;
      const headerH = 54;
      const bodyH = rowHeights.reduce((a, b) => a + b, 0);

      mCtx.font = `700 20px ${FONT}`;
      const titleLines = wrapText(mCtx, title, tableW);
      mCtx.font = `400 12.5px ${FONT}`;
      const subLines = wrapText(mCtx, subtitle, tableW);
      mCtx.font = `400 11.5px ${FONT}`;
      const footLines = wrapText(mCtx, footNote, tableW - 24);

      const topTitleH = titleLines.length * 26 + (subLines.length ? subLines.length * 18 + 6 : 0);
      const legendH = chips.length ? 38 : 12;
      const footH = footLines.length ? footLines.length * 17 + 22 : 0;
      const totalH = cardPad + topTitleH + legendH + headerH + bodyH + (footH ? footH + 14 : 0) + cardPad;

      const dpr = Math.min(2, Math.floor(16000 / Math.max(1, totalH)) || 1);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(totalW * dpr);
      canvas.height = Math.round(totalH * dpr);
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.textBaseline = 'middle';

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, totalW, totalH);

      let curY = cardPad;
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 20px ${FONT}`;
      ctx.textAlign = 'left';
      titleLines.forEach(ln => {
        ctx.fillText(ln, cardPad, curY + 13);
        curY += 26;
      });
      if (subLines.length) {
        curY += 4;
        ctx.fillStyle = '#475569';
        ctx.font = `400 12.5px ${FONT}`;
        subLines.forEach(ln => {
          ctx.fillText(ln, cardPad, curY + 9);
          curY += 18;
        });
      }
      curY += 10;

      // Legend bar
      let lx = cardPad;
      chips.forEach(ch => {
        ctx.font = `600 11.5px ${FONT}`;
        const tw = ctx.measureText(ch.text).width;
        const dot = ch.kind === 'win' ? 0 : 12;
        const pw = tw + 22 + dot;
        roundRectPath(ctx, lx, curY, pw, 26, 13);
        if (ch.kind === 'pomvg') {
          ctx.fillStyle = '#eff6ff';
          ctx.fill();
          ctx.strokeStyle = '#bfdbfe';
          ctx.stroke();
          ctx.fillStyle = '#2563eb';
          ctx.beginPath();
          ctx.arc(lx + 13, curY + 13, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1d4ed8';
        } else if (ch.kind === 'baseline') {
          ctx.fillStyle = '#fff7ed';
          ctx.fill();
          ctx.strokeStyle = '#fed7aa';
          ctx.stroke();
          ctx.fillStyle = '#ea580c';
          ctx.beginPath();
          ctx.arc(lx + 13, curY + 13, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#c2410c';
        } else {
          ctx.fillStyle = '#ecfdf5';
          ctx.fill();
          ctx.strokeStyle = '#a7f3d0';
          ctx.stroke();
          ctx.fillStyle = '#047857';
        }
        ctx.textAlign = 'left';
        ctx.fillText(ch.text, lx + 11 + dot, curY + 13.5);
        lx += pw + 8;
      });
      curY += legendH;

      const tableX = cardPad;
      const tableY = curY;
      const tableH = headerH + bodyH;
      const colXs = [tableX];
      colWidths.forEach(w => colXs.push(colXs[colXs.length - 1] + w));

      ctx.save();
      roundRectPath(ctx, tableX, tableY, tableW, tableH, 10);
      ctx.clip();

      // Table header
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(tableX, tableY, tableW, headerH);
      headers.forEach((h, ci) => {
        const cx = colXs[ci];
        const cw = colWidths[ci];
        ctx.textAlign = h.align;
        const tx = h.align === 'left' ? cx + 16 : (h.align === 'right' ? cx + cw - 16 : cx + cw * 0.5);
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 12px ${FONT}`;
        ctx.fillText(h.main, tx, h.sub ? tableY + 20 : tableY + headerH * 0.5);
        if (h.sub) {
          ctx.fillStyle = '#64748b';
          ctx.font = `500 10.5px ${FONT}`;
          ctx.fillText(h.sub, tx, tableY + 37);
        }
      });

      // Table body rows
      let ry = tableY + headerH;
      const rowTops = [];
      rows.forEach((r, ri) => {
        const rh = rowHeights[ri];
        rowTops.push(ry);
        const bg = r.isPomvg ? '#eff6ff' : (r.isBaseline ? '#fff7ed' : '#ffffff');
        ctx.fillStyle = bg;
        ctx.fillRect(colXs[1], ry, tableW - colWidths[0], rh);

        // Left bar inside method column
        ctx.fillStyle = r.isPomvg ? '#1d4ed8' : '#ea580c';
        ctx.fillRect(colXs[1], ry, 3.5, rh);

        // Method cell
        const mx = colXs[1] + 16;
        const methodCenterY = r.noteLines.length ? ry + 21 : ry + rh * 0.5;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 12.5px ${FONT}`;
        ctx.fillText(r.methodMain, mx, methodCenterY);
        if (r.regimeTxt) {
          const mW = ctx.measureText(r.methodMain).width;
          ctx.font = `700 10.5px ${FONT}`;
          const pillW = ctx.measureText(r.regimeTxt).width + 14;
          const px = mx + mW + 8;
          const py = methodCenterY - 9.5;
          roundRectPath(ctx, px, py, pillW, 19, 9.5);
          ctx.fillStyle = r.regimeKind === 'blind' ? '#f5f3ff' : (r.regimeKind === 'exif' ? '#ecfeff' : '#eff6ff');
          ctx.fill();
          ctx.strokeStyle = r.regimeKind === 'blind' ? '#ddd6fe' : (r.regimeKind === 'exif' ? '#a5f3fc' : '#bfdbfe');
          ctx.stroke();
          ctx.fillStyle = r.regimeKind === 'blind' ? '#6d28d9' : (r.regimeKind === 'exif' ? '#0e7490' : '#1d4ed8');
          ctx.fillText(r.regimeTxt, px + 7, methodCenterY + 0.5);
        }
        if (r.noteLines.length) {
          const boxX = mx;
          const boxY = ry + 34;
          const boxW = methodNoteMaxW;
          const boxH = r.noteLines.length * 14 + 10;
          roundRectPath(ctx, boxX, boxY, boxW, boxH, 6);
          ctx.fillStyle = r.noteWarn ? '#fffbeb' : '#f8fafc';
          ctx.fill();
          ctx.strokeStyle = r.noteWarn ? '#fde68a' : '#e2e8f0';
          ctx.stroke();
          ctx.fillStyle = r.noteWarn ? '#92400e' : '#475569';
          ctx.font = `500 10.5px ${FONT}`;
          r.noteLines.forEach((ln, li) => {
            ctx.fillText(ln, boxX + 7, boxY + 11 + li * 14);
          });
        }

        // Metric cells
        const winCol = r.isPomvg ? '#1d4ed8' : (r.isBaseline ? '#c2410c' : '#0f172a');
        r.metrics.forEach((cell, idx) => {
          const ci = idx + 2;
          const cx = colXs[ci] + colWidths[ci] * 0.5;
          ctx.textAlign = 'center';
          if (cell.isPartial) {
            ctx.font = `700 11.5px ${FONT}`;
            const pw = ctx.measureText(cell.main).width + 14;
            const cy = cell.sub ? ry + 15 : ry + rh * 0.5;
            roundRectPath(ctx, cx - pw * 0.5, cy - 9.5, pw, 19, 9.5);
            ctx.fillStyle = '#fef3c7';
            ctx.fill();
            ctx.strokeStyle = '#fde68a';
            ctx.stroke();
            ctx.fillStyle = '#b45309';
            ctx.fillText(cell.main, cx, cy + 0.5);
          } else {
            ctx.font = `${cell.isWin ? 700 : 600} 12px ${FONT}`;
            ctx.fillStyle = cell.isNa ? '#94a3b8' : (cell.isWin ? winCol : '#1e293b');
            ctx.fillText(cell.main, cx, cell.sub ? ry + 16 : ry + rh * 0.5);
          }
          if (cell.sub) {
            ctx.font = `500 10.5px ${FONT}`;
            ctx.fillStyle = '#64748b';
            ctx.fillText(cell.sub, cx, ry + 32);
          }
        });

        // Total time cell
        const tcIdx = colWidths.length - 1;
        const tRight = colXs[tcIdx] + colWidths[tcIdx] - 16;
        const tcY = ry + rh * 0.5;
        ctx.textAlign = 'right';
        ctx.font = `${r.time.isWin ? 700 : 600} 12px ${FONT}`;
        ctx.fillStyle = r.time.isWin ? winCol : '#1e293b';
        ctx.fillText(r.time.val, tRight, tcY);
        if (r.time.spTxt) {
          const tvW = ctx.measureText(r.time.val).width;
          ctx.font = `700 10.5px ${FONT}`;
          const spW = ctx.measureText(r.time.spTxt).width + 12;
          const spX = tRight - tvW - 8 - spW;
          roundRectPath(ctx, spX, tcY - 9.5, spW, 19, 9.5);
          ctx.fillStyle = '#ecfdf5';
          ctx.fill();
          ctx.strokeStyle = '#86efac';
          ctx.stroke();
          ctx.fillStyle = '#047857';
          ctx.textAlign = 'center';
          ctx.fillText(r.time.spTxt, spX + spW * 0.5, tcY + 0.5);
        }

        // Row horizontal border
        ctx.beginPath();
        ctx.lineWidth = r.isGroupStart ? 1.5 : 1;
        ctx.strokeStyle = r.isGroupStart ? '#cbd5e1' : (r.isRegimeSplit ? '#cbd5e1' : '#e2e8f0');
        ctx.setLineDash(r.isRegimeSplit && !r.isGroupStart ? [4, 3] : []);
        const startX = r.isGroupStart ? tableX : colXs[1];
        ctx.moveTo(startX, ry);
        ctx.lineTo(tableX + tableW, ry);
        ctx.stroke();
        ctx.setLineDash([]);
        ry += rh;
      });

      // Header bottom divider
      ctx.beginPath();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#cbd5e1';
      ctx.moveTo(tableX, tableY + headerH);
      ctx.lineTo(tableX + tableW, tableY + headerH);
      ctx.stroke();

      // Merged rowspan Dataset cells on column 0
      dsGroups.forEach((g, gi) => {
        const gy = rowTops[g.rowStart];
        let gh = 0;
        for (let i = 0; i < g.rowCount; i += 1) gh += rowHeights[g.rowStart + i];
        ctx.fillStyle = '#fcfdff';
        ctx.fillRect(tableX, gy, colWidths[0], gh);
        ctx.fillStyle = g.isRefFree ? '#6366f1' : '#2563eb';
        ctx.fillRect(tableX, gy, 3.5, gh);
        if (gi > 0) {
          ctx.beginPath();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#cbd5e1';
          ctx.moveTo(tableX, gy);
          ctx.lineTo(colXs[1], gy);
          ctx.stroke();
        }
        ctx.textAlign = 'left';
        ctx.fillStyle = '#0f172a';
        ctx.font = `700 13px ${FONT}`;
        ctx.fillText(`${g.name} →`, tableX + 14, gy + 21);

        let bx = tableX + 14;
        const by = gy + 35;
        ctx.font = `600 10.5px ${FONT}`;
        const cw1 = ctx.measureText(g.count).width + 12;
        roundRectPath(ctx, bx, by, cw1, 18, 9);
        ctx.fillStyle = '#f1f5f9';
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.stroke();
        ctx.fillStyle = '#475569';
        ctx.fillText(g.count, bx + 6, by + 9.5);
        bx += cw1 + 5;

        if (g.type) {
          ctx.font = `700 10.5px ${FONT}`;
          const tw2 = ctx.measureText(g.type).width + 12;
          if (bx + tw2 <= colXs[1] - 6) {
            roundRectPath(ctx, bx, by, tw2, 18, 9);
            ctx.fillStyle = g.isRefFree ? '#eef2ff' : '#ecfdf5';
            ctx.fill();
            ctx.strokeStyle = g.isRefFree ? '#c7d2fe' : '#a7f3d0';
            ctx.stroke();
            ctx.fillStyle = g.isRefFree ? '#4338ca' : '#047857';
            ctx.fillText(g.type, bx + 6, by + 9.5);
          }
        }
      });

      // Vertical divider after dataset column
      ctx.beginPath();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#e2e8f0';
      ctx.moveTo(colXs[1], tableY + headerH);
      ctx.lineTo(colXs[1], tableY + tableH);
      ctx.stroke();

      ctx.restore();

      // Table outer border
      roundRectPath(ctx, tableX, tableY, tableW, tableH, 10);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();

      // Footnote box
      if (footLines.length) {
        const fy = tableY + tableH + 14;
        roundRectPath(ctx, tableX, fy, tableW, footH, 8);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.stroke();
        ctx.fillStyle = '#475569';
        ctx.font = `400 11.5px ${FONT}`;
        ctx.textAlign = 'left';
        footLines.forEach((ln, li) => {
          ctx.fillText(ln, tableX + 12, fy + 18 + li * 17);
        });
      }
      return canvas;
    }

    buttons.forEach(btn => {
      const idleLabel = btn.textContent.trim();
      btn.addEventListener('click', () => {
        const card = document.getElementById(btn.dataset.exportPng || '');
        if (!card || btn.disabled) return;
        btn.disabled = true;
        btn.classList.add('is-busy');
        btn.classList.remove('is-done');
        btn.textContent = isZh ? '正在生成 PNG…' : 'Rendering PNG…';
        window.requestAnimationFrame(() => {
          try {
            const canvas = exportSummaryCardPng(card);
            const fnameBase = btn.dataset.exportName || 'PoMVG_v3.0.0_Cross_Dataset_Benchmark_Summary';
            const fname = `${fnameBase}_${isZh ? 'zh' : 'en'}.png`;
            const finish = url => {
              const a = document.createElement('a');
              a.href = url;
              a.download = fname;
              document.body.appendChild(a);
              a.click();
              a.remove();
              btn.disabled = false;
              btn.classList.remove('is-busy');
              btn.classList.add('is-done');
              btn.textContent = isZh ? '已导出 PNG ✓' : 'Exported PNG ✓';
              window.setTimeout(() => {
                btn.classList.remove('is-done');
                btn.textContent = idleLabel;
              }, 2400);
            };
            if (typeof canvas.toBlob === 'function') {
              canvas.toBlob(blob => {
                if (!blob) {
                  finish(canvas.toDataURL('image/png'));
                  return;
                }
                const objUrl = URL.createObjectURL(blob);
                finish(objUrl);
                window.setTimeout(() => URL.revokeObjectURL(objUrl), 30000);
              }, 'image/png');
            } else {
              finish(canvas.toDataURL('image/png'));
            }
          } catch (err) {
            btn.disabled = false;
            btn.classList.remove('is-busy');
            btn.textContent = isZh ? '导出失败' : 'Export Failed';
            window.setTimeout(() => { btn.textContent = idleLabel; }, 2400);
          }
        });
      });
    });
  }

  function initV220ScriptViewer(root) {
    if (!root) return;
    root.querySelectorAll('[data-script-toggle]').forEach(btn => {
      const targetId = btn.dataset.scriptToggle;
      const panel = targetId ? document.getElementById(targetId) : null;
      if (!panel) return;
      btn.addEventListener('click', () => {
        const willOpen = panel.hidden;
        panel.hidden = !willOpen;
        btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        const nextLabel = willOpen ? btn.dataset.closeLabel : btn.dataset.openLabel;
        if (nextLabel) btn.textContent = nextLabel;
      });
    });

    function copyTextFallback(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
      ta.remove();
      return ok;
    }

    root.querySelectorAll('[data-script-copy]').forEach(btn => {
      const codeEl = document.getElementById(btn.dataset.scriptCopy || '');
      if (!codeEl) return;
      const idleLabel = btn.textContent.trim();
      btn.addEventListener('click', () => {
        const text = codeEl.textContent || '';
        const flash = () => {
          btn.textContent = btn.dataset.copiedLabel || 'Copied';
          window.setTimeout(() => { btn.textContent = idleLabel; }, 1800);
        };
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text).then(flash, () => {
            if (copyTextFallback(text)) flash();
          });
        } else if (copyTextFallback(text)) {
          flash();
        }
      });
    });

    root.querySelectorAll('[data-script-newtab]').forEach(btn => {
      const codeEl = document.getElementById(btn.dataset.scriptNewtab || '');
      if (!codeEl) return;
      btn.addEventListener('click', () => {
        const blob = new Blob([codeEl.textContent || ''], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener');
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
    });
  }

  initKittiWorkbench(dashboard);
  initV220Cloud3DViewer(dashboard);
  initV220SummaryPngExport(dashboard);
  initV220ScriptViewer(dashboard);
  update();
  revealTarget(window.location.hash);
});
