import { useState } from 'react';
import {
  getBladeWidthMeters,
  getUpgradeCost,
  PAINT_SWATCHES,
  PAINT_ZONE_LABELS,
  PAINT_ZONES,
  UPGRADE_DEFS,
  VEHICLE_DEFS,
} from '../game/config';
import type {
  PaintZone,
  UpgradeKey,
  UpgradeLevels,
  VehicleColors,
  VehicleType,
} from '../game/types';

type ShopTab = 'upgrades' | 'fleet' | 'paint';

interface ShopModalProps {
  coins: number;
  truckHp: number;
  repairCost: number;
  upgrades: UpgradeLevels;
  activeBladeLevel: number;
  selectedVehicle: VehicleType;
  unlockedVehicles: VehicleType[];
  paintColors: VehicleColors;
  unlockedPaints: Record<PaintZone, string[]>;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onSetBladeLevel: (level: number) => void;
  onRepairTruck: () => void;
  onSelectVehicle: (type: VehicleType) => void;
  onSelectPaint: (zone: PaintZone, hex: string) => void;
  onClose: () => void;
}

function StatBar({ label, value, max = 1.5, color }: { label: string; value: number; max?: number; color: string }) {
  const ratio = Math.max(0.1, Math.min(1, value / max));
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-11 font-bold text-[#615749] shrink-0">{label}</span>
      <div className="flex-1 h-2 rounded bg-[#dfd5c3] overflow-hidden border border-[#cabba2]">
        <div
          className={`h-full origin-left ${color}`}
          style={{ transform: `scaleX(${ratio})` }}
        />
      </div>
    </div>
  );
}

export function ShopModal({
  coins,
  truckHp,
  repairCost,
  upgrades,
  activeBladeLevel,
  selectedVehicle,
  unlockedVehicles,
  paintColors,
  unlockedPaints,
  onBuyUpgrade,
  onSetBladeLevel,
  onRepairTruck,
  onSelectVehicle,
  onSelectPaint,
  onClose,
}: ShopModalProps) {
  const [tab, setTab] = useState<ShopTab>('upgrades');
  const [activeZone, setActiveZone] = useState<PaintZone>('primary');

  const needsRepair = truckHp < 100;
  const canFullRepair = needsRepair && coins >= repairCost;
  const canPartialRepair = needsRepair && !canFullRepair && coins >= 6;
  const hpColor =
    truckHp >= 65 ? 'bg-[#2d6a4f]' : truckHp >= 35 ? 'bg-[#d9821e]' : 'bg-[#c83e2f]';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-[#101c28]/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="garage-shop-title"
    >
      <div className="alpine-card w-full max-w-2xl rounded-2xl p-4 sm:p-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-[#dfd2bc] pb-2.5">
          <div>
            <h2
              id="garage-shop-title"
              className="font-display text-2xl sm:text-3xl font-extrabold text-[#1d2b3a] leading-tight"
            >
              Timberline Garage
            </h2>
            <p className="text-xs sm:text-sm text-[#5c5347] mt-0.5">
              Upgrades, plow fleet, and custom paint bay.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="bg-[#eee4d1] border border-[#d2c1a4] rounded-lg px-3 py-1.5 font-mono font-bold text-[#1d2b3a] tabular-nums text-sm">
              {coins.toLocaleString()}c
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn-alpine-secondary w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer font-bold"
              aria-label="Close Garage Shop"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {([
            ['upgrades', 'Upgrades & Repair'],
            ['fleet', 'Plow Fleet'],
            ['paint', 'Paint Shop'],
          ] as [ShopTab, string][]).map(([id, label]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`shop-tab-${id}`}
                onClick={() => setTab(id)}
                className={`py-2 px-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1d2b3a] text-[#fff8eb] border-[#1d2b3a]'
                    : 'bg-[#efe6d6] text-[#3a332b] border-[#cbbca3] hover:bg-[#e5dac6]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: UPGRADES & REPAIR */}
        {tab === 'upgrades' && (
          <>
            <div className="mt-3 rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[180px]">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base">Plow Condition</h3>
                  <span
                    data-testid="shop-plow-hp"
                    className="font-mono text-xs font-bold tabular-nums text-[#1d2b3a]"
                  >
                    {truckHp}% HP
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full rounded bg-[#ddd3c1] overflow-hidden border border-[#c5b79f]">
                  <div
                    className={`h-full ${hpColor} transition-transform duration-150 origin-left`}
                    style={{ transform: `scaleX(${Math.max(0.01, truckHp / 100)})` }}
                  />
                </div>
                <p className="text-xs text-[#615749] mt-1">
                  {needsRepair
                    ? truckHp < 65
                      ? 'Damage slows top speed and pulls steering off-center.'
                      : 'Minor dents reduce plow speed slightly.'
                    : 'Rig is tuned and running smoothly.'}
                </p>
              </div>
              <button
                type="button"
                data-testid="repair-plow-btn"
                disabled={!canFullRepair && !canPartialRepair}
                onClick={onRepairTruck}
                className={`px-4 py-2 rounded-lg text-xs font-bold tabular-nums whitespace-nowrap transition-colors ${
                  !needsRepair
                    ? 'bg-[#d8cebb] text-[#6d6253] cursor-default'
                    : canFullRepair || canPartialRepair
                      ? 'btn-alpine-primary cursor-pointer'
                      : 'bg-[#e1d8c8] text-[#7a6f60] border border-[#c9bda8] cursor-not-allowed'
                }`}
              >
                {!needsRepair
                  ? 'Full Condition'
                  : canFullRepair
                    ? `Repair All · ${repairCost}c`
                    : canPartialRepair
                      ? `Patch Up · ${coins}c`
                      : `Need ${repairCost}c`}
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {UPGRADE_DEFS.map((def) => {
                const level = upgrades[def.key];
                const cost = getUpgradeCost(def.key, level);
                const isMax = cost === null;
                const canAfford = cost !== null && coins >= cost;

                return (
                  <div
                    key={def.key}
                    className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base">{def.name}</h3>
                        <span className="font-mono text-xs font-bold text-[#2d6a4f] tabular-nums">
                          {def.key === 'blade' && level > 1
                            ? `${getBladeWidthMeters(activeBladeLevel).toFixed(1)}m / ${def.statLabel(level)}`
                            : def.statLabel(level)}
                        </span>
                      </div>
                      <p className="text-xs text-[#615749] mt-0.5">{def.role}</p>
                    </div>

                    {def.key === 'blade' && level > 1 && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#e9dfce] px-2.5 py-1.5 border border-[#d1c1a7]">
                        <span className="text-[11px] font-bold text-[#52483b]">Active Width</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="shop-blade-shrink"
                            disabled={activeBladeLevel <= 1}
                            onClick={() => onSetBladeLevel(activeBladeLevel - 1)}
                            className="w-6 h-6 rounded bg-[#f8f2e4] border border-[#bcae96] font-bold text-xs text-[#1d2b3a] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            aria-label="Shrink plow blade width"
                          >
                            −
                          </button>
                          <span
                            data-testid="shop-blade-active-label"
                            className="font-mono text-[11px] font-bold text-[#1d2b3a] tabular-nums w-9 text-center"
                          >
                            {getBladeWidthMeters(activeBladeLevel).toFixed(1)}m
                          </span>
                          <button
                            type="button"
                            data-testid="shop-blade-widen"
                            disabled={activeBladeLevel >= level}
                            onClick={() => onSetBladeLevel(activeBladeLevel + 1)}
                            className="w-6 h-6 rounded bg-[#f8f2e4] border border-[#bcae96] font-bold text-xs text-[#1d2b3a] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            aria-label="Widen plow blade width"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1" aria-label={`Level ${level} of ${def.maxLevel}`}>
                        {Array.from({ length: def.maxLevel }).map((_, i) => (
                          <span
                            key={i}
                            className={`h-2.5 w-5 rounded-sm border ${
                              i < level
                                ? 'bg-[#c83e2f] border-[#8b2318]'
                                : 'bg-[#dfd5c3] border-[#bfb198]'
                            }`}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={isMax || !canAfford}
                        onClick={() => onBuyUpgrade(def.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold tabular-nums whitespace-nowrap transition-colors ${
                          isMax
                            ? 'bg-[#d8cebb] text-[#6d6253] cursor-default'
                            : canAfford
                              ? 'btn-alpine-primary cursor-pointer'
                              : 'bg-[#e1d8c8] text-[#7a6f60] border border-[#c9bda8] cursor-not-allowed'
                        }`}
                      >
                        {isMax ? 'Maxed' : `${cost}c`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* TAB 2: PLOW FLEET */}
        {tab === 'fleet' && (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {VEHICLE_DEFS.map((v) => {
              const owned = unlockedVehicles.includes(v.id);
              const equipped = selectedVehicle === v.id;
              const canAfford = coins >= v.cost;

              return (
                <div
                  key={v.id}
                  className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 ${
                    equipped
                      ? 'bg-[#e9f0ec] border-[#2d6a4f]'
                      : 'bg-[#f3ece0] border-[#d5c5ab]'
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-bold text-[#1d2b3a] text-sm sm:text-base">{v.name}</h3>
                      {equipped && (
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#2d6a4f]">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#615749] mt-0.5">{v.tagline}</p>

                    <div className="mt-2.5 flex flex-col gap-1.5">
                      <StatBar label="Speed" value={v.speedMult} max={1.3} color="bg-[#d96926]" />
                      <StatBar label="Turn" value={v.turnMult} max={1.6} color="bg-[#2d6a4f]" />
                      <StatBar label="Blade" value={v.bladeMult} max={1.4} color="bg-[#1f7a8c]" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#ddd1bc]">
                    <span className="font-mono text-[11px] font-bold text-[#615749]">
                      Armor {Math.round((1 / v.hpResist) * 100)}%
                    </span>
                    <button
                      type="button"
                      data-testid={`vehicle-btn-${v.id}`}
                      disabled={equipped || (!owned && !canAfford)}
                      onClick={() => onSelectVehicle(v.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold tabular-nums whitespace-nowrap transition-colors ${
                        equipped
                          ? 'bg-[#2d6a4f] text-[#fff8eb] cursor-default'
                          : owned
                            ? 'btn-alpine-secondary cursor-pointer'
                            : canAfford
                              ? 'btn-alpine-primary cursor-pointer'
                              : 'bg-[#e1d8c8] text-[#7a6f60] border border-[#c9bda8] cursor-not-allowed'
                      }`}
                    >
                      {equipped ? 'Equipped' : owned ? 'Equip' : `Buy · ${v.cost}c`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 3: 6-ZONE PAINT SHOP */}
        {tab === 'paint' && (
          <div className="mt-3">
            {/* Live Color Preview Bar */}
            <div className="rounded-xl bg-[#f3ece0] border border-[#d5c5ab] p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-[#1d2b3a]">Active Paint Scheme</h3>
                <p className="text-xs text-[#615749]">Pick a zone below to buy &amp; apply colors.</p>
              </div>
              <div className="flex items-center gap-1.5">
                {PAINT_ZONES.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setActiveZone(z)}
                    title={`${PAINT_ZONE_LABELS[z]}: ${paintColors[z]}`}
                    className={`w-7 h-7 rounded-lg border-2 cursor-pointer transition-transform ${
                      activeZone === z
                        ? 'border-[#1d2b3a] scale-110'
                        : 'border-black/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: paintColors[z] }}
                  />
                ))}
              </div>
            </div>

            {/* Zone Selector */}
            <div className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {PAINT_ZONES.map((z) => {
                const active = activeZone === z;
                return (
                  <button
                    key={z}
                    type="button"
                    data-testid={`paint-zone-${z}`}
                    onClick={() => setActiveZone(z)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#2d6a4f] text-[#fff8eb] border-[#1f4d39]'
                        : 'bg-[#f3ece0] text-[#3a332b] border-[#cbbca3] hover:bg-[#e7dcc9]'
                    }`}
                  >
                    {PAINT_ZONE_LABELS[z]}
                  </button>
                );
              })}
            </div>

            {/* Swatches for Selected Zone */}
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PAINT_SWATCHES[activeZone].map((sw, idx) => {
                const owned = unlockedPaints[activeZone].includes(sw.hex);
                const active = paintColors[activeZone] === sw.hex;
                const canAfford = coins >= sw.cost;

                return (
                  <button
                    key={sw.hex}
                    type="button"
                    data-testid={`paint-swatch-${idx}`}
                    disabled={active || (!owned && !canAfford)}
                    onClick={() => onSelectPaint(activeZone, sw.hex)}
                    className={`rounded-xl p-2.5 border flex items-center justify-between gap-2 text-left transition-colors ${
                      active
                        ? 'bg-[#1d2b3a] text-[#fff8eb] border-[#1d2b3a] cursor-default'
                        : owned
                          ? 'bg-[#f3ece0] text-[#1d2b3a] border-[#cbbca3] hover:border-[#2d6a4f] cursor-pointer'
                          : canAfford
                            ? 'bg-[#f3ece0] text-[#1d2b3a] border-[#d5c5ab] hover:border-[#d96926] cursor-pointer'
                            : 'bg-[#eae2d3] text-[#7a6f60] border-[#d3c8b4] opacity-75 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-6 h-6 rounded-md border border-black/25 shrink-0"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <span className="text-xs font-bold truncate">{sw.name}</span>
                    </div>
                    <span className="font-mono text-[10px] font-bold shrink-0 tabular-nums">
                      {active ? 'On' : owned ? 'Owned' : `${sw.cost}c`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-alpine-primary px-6 py-2 rounded-xl font-bold text-sm cursor-pointer"
          >
            Back to Roads
          </button>
        </div>
      </div>
    </div>
  );
}
