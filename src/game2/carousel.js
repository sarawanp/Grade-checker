    function drawCarouselRide(cp, camX, camY, baseGroundY) {
      // ม้าหมุนขนาดจริง: รัศมีตามโจทย์ (1 m = ความสูงไรเดอร์/1.6) ความสูงทั้งหลังราว 6.2 m
      const F = sprites.carouselFrame;
      if (!cp || !F) return;
      const PXM = pxPerM();
      const R = cp.rpx || cp.r * PXM;
      const cx = cp.rideCenterX - camX;
      if (cx + R * 1.3 < -60 || cx - R * 1.3 > viewW + 60) return;
      const gy = baseGroundY - camY;

      const isSim = gameState.cpIndex === 0 && gameState.cpPhase === 'simulating' && gameState.sim.mode === 'circular_v';
      const W0 = Math.max(1.0, 2 * Math.PI / (cp.T || 6));
      const angle = isSim ? gameState.sim.rideAngle : gameState.time * W0;

      const nw = F.width, nh = F.height;
      const s = 6.2 * PXM / nh;
      const ROOF = 0.47, COL = 0.795;
      const y0 = gy + 6 - nh * s;
      const Wp = Math.max(nw * s, 2 * R * 1.12);
      const Wr = Math.max(nw * s, 2 * R * 1.16);
      const Wc = nw * s;
      const rx = R * 0.86;
      const ry = nh * s * 0.06;
      const deckY = y0 + nh * s * 0.865;
      const roofY = y0 + nh * s * 0.45;

      const N = Math.max(6, Math.min(14, Math.round(2 * Math.PI * rx / (PXM * 2.4))));
      const horses = Array.from({ length: N }, (_, idx) => {
        const a = angle + idx * (Math.PI * 2 / N);
        const depth = Math.cos(a);
        const xPos = cx + Math.sin(a) * rx;
        const baseY = deckY - depth * ry;
        const topY = roofY - depth * ry * 0.6;
        const bob = Math.sin(gameState.time * 2.2 + idx * 1.7) * PXM * 0.08;
        const yPos = baseY - (baseY - topY) * 0.2 + bob;
        return { idx, a, depth, xPos, yPos, baseY, topY };
      });

      function pole(h, k) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#7a4a12'; ctx.lineWidth = 7 * k;
        ctx.beginPath(); ctx.moveTo(h.xPos, h.topY); ctx.lineTo(h.xPos, h.baseY); ctx.stroke();
        ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 4 * k;
        ctx.beginPath(); ctx.moveTo(h.xPos, h.topY); ctx.lineTo(h.xPos, h.baseY); ctx.stroke();
        ctx.restore();
      }

      function renderHorse(h) {
        const k = 0.82 + 0.18 * ((h.depth + 1) * 0.5);
        pole(h, k);
        if (!sprites.carouselHorse) return;
        const hw = 1.9 * PXM * k;
        const hh = (sprites.carouselHorse.height / sprites.carouselHorse.width) * hw;
        const dir = Math.cos(h.a) >= 0 ? 1 : -1;
        ctx.save();
        ctx.translate(h.xPos, h.yPos);
        ctx.scale(dir, 1);
        if (h.depth < 0) ctx.filter = 'brightness(0.86)';
        ctx.drawImage(sprites.carouselHorse, -hw * 0.52, -hh * 0.62, hw, hh);
        ctx.restore();

        if (h.idx === 0 && isSim && gameState.sim.riderOnRide) {
          // ไรเดอร์นั่งคร่อมหลังม้า (ขาทับลำตัวม้า)
          ctx.save();
          ctx.translate(h.xPos - dir * hw * 0.04, h.yPos + hh * 0.06);
          ctx.scale(0.82, 0.82);
          drawRider(0, 0);
          ctx.restore();
          ctx.save();
          ctx.strokeStyle = '#fde047';
          ctx.fillStyle = '#fde047';
          ctx.lineWidth = 4;
          const ax1 = h.xPos;
          const ay1 = h.yPos - hh * 0.62 - PXM * 1.4;
          const ax2 = ax1 + dir * PXM * 0.9;
          ctx.beginPath(); ctx.moveTo(ax1, ay1); ctx.lineTo(ax2, ay1); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(ax2, ay1); ctx.lineTo(ax2 - dir * 12, ay1 - 7); ctx.lineTo(ax2 - dir * 12, ay1 + 7); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }

      // ม้าด้านหลัง → พื้นม้าหมุน → เสากลาง → ม้าด้านหน้า → หลังคา
      horses.filter((h) => h.depth < 0).forEach(renderHorse);
      ctx.drawImage(F, 0, nh * COL, nw, nh * (1 - COL), cx - Wp / 2, y0 + nh * COL * s, Wp, nh * (1 - COL) * s);
      ctx.drawImage(F, 0, nh * ROOF - 2, nw, nh * (COL - ROOF) + 4, cx - Wc / 2, y0 + (nh * ROOF - 2) * s, Wc, (nh * (COL - ROOF) + 4) * s);
      horses.filter((h) => h.depth >= 0).sort((a, b) => a.depth - b.depth).forEach(renderHorse);
      const stretch = Wr / (nw * s);
      const rh = nh * ROOF * s * (1 + 0.15 * Math.min(2, stretch - 1));
      ctx.drawImage(F, 0, 0, nw, nh * ROOF, cx - Wr / 2, y0 + nh * ROOF * s - rh, Wr, rh);
    }
