import React, { useState, useMemo } from 'react';
import { 
  Bookmark, CheckCircle2, Circle, Star, MapPin, 
  Sparkles, Award, ArrowUpRight, Compass, Filter
} from 'lucide-react';
import { SavedPlace, PlaceCategory } from '../types';

interface SavedPlacesDashboardProps {
  savedPlaces: SavedPlace[];
  setSavedPlaces: (places: SavedPlace[]) => void;
  categories: PlaceCategory[];
}

// Consistent colors for category bar charts
const BAR_COLORS = [
  'bg-blue-600',
  'bg-emerald-600',
  'bg-violet-600',
  'bg-amber-500',
  'bg-rose-500',
  'bg-cyan-600',
  'bg-indigo-500',
  'bg-orange-500',
  'bg-teal-600',
  'bg-fuchsia-600'
];

export function SavedPlacesDashboard({
  savedPlaces,
  setSavedPlaces,
  categories: _categories
}: SavedPlacesDashboardProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'visited' | 'unvisited'>('all');

  // Compute analytics
  const stats = useMemo(() => {
    const total = savedPlaces.length;
    const visitedCount = savedPlaces.filter(p => p.visited === true).length;
    const unvisitedCount = total - visitedCount;
    const visitedPercentage = total > 0 ? Math.round((visitedCount / total) * 100) : 0;

    // Category frequency breakdown
    const catMap: Record<string, { total: number; visited: number }> = {};
    let ratedSum = 0;
    let ratedCount = 0;

    savedPlaces.forEach(p => {
      const cat = p.category || 'Outros';
      if (!catMap[cat]) {
        catMap[cat] = { total: 0, visited: 0 };
      }
      catMap[cat].total += 1;
      if (p.visited) {
        catMap[cat].visited += 1;
      }

      if (typeof p.rating === 'number' && p.rating > 0) {
        ratedSum += p.rating;
        ratedCount += 1;
      }
    });

    // Sort categories descending by count
    const sortedCategories = Object.entries(catMap)
      .map(([category, data]) => ({
        category,
        count: data.total,
        visited: data.visited,
        percentage: total > 0 ? Math.round((data.total / total) * 100) : 0,
        visitedRate: data.total > 0 ? Math.round((data.visited / data.total) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count);

    const topCategory = sortedCategories.length > 0 ? sortedCategories[0] : null;
    const avgRating = ratedCount > 0 ? (ratedSum / ratedCount).toFixed(1) : null;
    const maxCatCount = sortedCategories.length > 0 ? sortedCategories[0].count : 1;

    return {
      total,
      visitedCount,
      unvisitedCount,
      visitedPercentage,
      sortedCategories,
      topCategory,
      avgRating,
      maxCatCount
    };
  }, [savedPlaces]);

  // Toggle visited status for a place
  const handleToggleVisited = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = savedPlaces.map(p => {
      if (p.id === id) {
        return { ...p, visited: !p.visited };
      }
      return p;
    });
    setSavedPlaces(updated);
  };

  // Filtered places for quick management list
  const visiblePlaces = useMemo(() => {
    if (filterMode === 'visited') return savedPlaces.filter(p => p.visited);
    if (filterMode === 'unvisited') return savedPlaces.filter(p => !p.visited);
    return savedPlaces;
  }, [savedPlaces, filterMode]);

  if (savedPlaces.length === 0) {
    return (
      <div className="py-8 px-4 text-center space-y-4">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
          <Bookmark className="w-8 h-8" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-800">Nenhum local salvo ainda</h3>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            Quando você salvar estabelecimentos e pontos no mapa, este painel exibirá gráficos de barras das suas categorias mais frequentes e controle de visitas.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-4">
      {/* Overview Cards Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            Visão Geral dos Locais
          </h3>
          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
            {stats.total} {stats.total === 1 ? 'local' : 'locais'} no total
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {/* Card 1: Total Salvos */}
          <div className="bg-slate-50 border border-slate-100 p-3 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-medium">Salvos</span>
              <Bookmark className="w-4 h-4 text-blue-600" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-black text-slate-900">{stats.total}</span>
              <span className="text-[10px] text-slate-500 font-medium">estabelecimentos</span>
            </div>
          </div>

          {/* Card 2: Total Visitados */}
          <div className="bg-emerald-50/60 border border-emerald-100 p-3 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-emerald-700 mb-1">
              <span className="text-xs font-medium">Visitados</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-black text-emerald-950">{stats.visitedCount}</span>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded-md">
                {stats.visitedPercentage}%
              </span>
            </div>
          </div>

          {/* Card 3: Top Categoria */}
          <div className="bg-slate-50 border border-slate-100 p-3 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-medium">Mais Frequente</span>
              <Award className="w-4 h-4 text-amber-500" />
            </div>
            <div className="truncate">
              <div className="text-sm font-bold text-slate-800 truncate">
                {stats.topCategory?.category || 'Nenhuma'}
              </div>
              <div className="text-[10px] text-slate-500 font-medium">
                {stats.topCategory ? `${stats.topCategory.count} locais (${stats.topCategory.percentage}%)` : '-'}
              </div>
            </div>
          </div>

          {/* Card 4: Avaliação Média */}
          <div className="bg-slate-50 border border-slate-100 p-3 rounded-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-500 mb-1">
              <span className="text-xs font-medium">Média Estrelas</span>
              <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-black text-slate-900">
                {stats.avgRating || '—'}
              </span>
              {stats.avgRating && <span className="text-xs text-amber-500">★</span>}
              <span className="text-[10px] text-slate-500 font-medium ml-1">avaliação</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bar Chart 1: Categorias Mais Frequentes */}
      <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Categorias Mais Frequentes
            </h4>
            <p className="text-[11px] text-slate-500">Distribuição proporcional dos seus lugares salvos</p>
          </div>
          <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
            Gráfico de Barras
          </span>
        </div>

        <div className="space-y-2.5 pt-1">
          {stats.sortedCategories.map((item, idx) => {
            const barWidth = Math.max(12, Math.round((item.count / stats.maxCatCount) * 100));
            const barColor = BAR_COLORS[idx % BAR_COLORS.length];

            return (
              <div key={item.category} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 flex items-center gap-1.5 truncate max-w-[200px]">
                    <span className={`w-2 h-2 rounded-full ${barColor}`} />
                    <span className="truncate">{item.category}</span>
                  </span>
                  <div className="flex items-center gap-1.5 text-slate-600 font-medium tabular-nums text-[11px]">
                    <span className="font-bold text-slate-800">{item.count}</span>
                    <span className="text-slate-400">({item.percentage}%)</span>
                  </div>
                </div>

                {/* Simple Horizontal Bar */}
                <div className="w-full bg-slate-200/70 rounded-full h-2.5 overflow-hidden flex">
                  <div 
                    className={`${barColor} h-full rounded-full transition-all duration-500`}
                    style={{ width: `${barWidth}%` }}
                    title={`${item.category}: ${item.count} locais (${item.percentage}%)`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bar Chart 2: Comparativo Visitados vs A Visitar */}
      <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Locais Visitados vs A Visitar
            </h4>
            <p className="text-[11px] text-slate-500">Progresso de exploração dos seus favoritos</p>
          </div>
          <span className="text-xs font-extrabold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
            {stats.visitedPercentage}% Concluído
          </span>
        </div>

        {/* Stacked Proportional Bar */}
        <div className="w-full bg-slate-200/80 rounded-full h-3.5 overflow-hidden flex shadow-inner">
          <div 
            className="bg-emerald-500 h-full transition-all duration-500"
            style={{ width: `${stats.visitedPercentage}%` }}
            title={`Visitados: ${stats.visitedCount} (${stats.visitedPercentage}%)`}
          />
          <div 
            className="bg-slate-400 h-full transition-all duration-500"
            style={{ width: `${100 - stats.visitedPercentage}%` }}
            title={`Pendentes: ${stats.unvisitedCount} (${100 - stats.visitedPercentage}%)`}
          />
        </div>

        {/* Legend */}
        <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
          <div className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-100">
            <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
            <div className="truncate">
              <div className="font-bold text-slate-800">{stats.visitedCount} Visitados</div>
              <div className="text-[10px] text-slate-400">{stats.visitedPercentage}% do total</div>
            </div>
          </div>
          <div className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-100">
            <span className="w-3 h-3 rounded-full bg-slate-400 shrink-0" />
            <div className="truncate">
              <div className="font-bold text-slate-800">{stats.unvisitedCount} A Visitar</div>
              <div className="text-[10px] text-slate-400">{100 - stats.visitedPercentage}% restantes</div>
            </div>
          </div>
        </div>
      </div>

      {/* Bar Chart 3: Taxa de Visita por Categoria */}
      <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
        <div>
          <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Visitas por Categoria
          </h4>
          <p className="text-[11px] text-slate-500">Quantos locais de cada categoria você já conheceu</p>
        </div>

        <div className="space-y-2.5">
          {stats.sortedCategories.map((item) => (
            <div key={`vis-${item.category}`} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 truncate max-w-[190px]">
                  {item.category}
                </span>
                <span className="text-[11px] font-bold text-slate-600">
                  {item.visited} de {item.count} <span className="text-slate-400 font-normal">({item.visitedRate}%)</span>
                </span>
              </div>
              <div className="w-full bg-slate-200/70 rounded-full h-2 overflow-hidden flex">
                <div 
                  className="bg-emerald-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${item.visitedRate}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Quick Check List */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Marcar Visitas nos Locais
            </h4>
          </div>
          
          {/* Quick Filter */}
          <div className="flex bg-slate-100 p-0.5 rounded-lg text-[10px] font-bold">
            <button
              onClick={() => setFilterMode('all')}
              className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
            >
              Todos ({stats.total})
            </button>
            <button
              onClick={() => setFilterMode('visited')}
              className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${filterMode === 'visited' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'}`}
            >
              Visitados ({stats.visitedCount})
            </button>
            <button
              onClick={() => setFilterMode('unvisited')}
              className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${filterMode === 'unvisited' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
            >
              Pendentes ({stats.unvisitedCount})
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          Toque no círculo para alternar o status de visita e atualizar as estatísticas instantaneamente:
        </p>

        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
          {visiblePlaces.map(place => (
            <div
              key={place.id}
              onClick={(e) => handleToggleVisited(place.id, e)}
              className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer select-none ${
                place.visited 
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950' 
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                <button
                  type="button"
                  onClick={(e) => handleToggleVisited(place.id, e)}
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90 ${
                    place.visited 
                      ? 'text-emerald-600' 
                      : 'text-slate-300 hover:text-slate-400'
                  }`}
                >
                  {place.visited ? (
                    <CheckCircle2 className="w-5 h-5 fill-emerald-100 text-emerald-600" />
                  ) : (
                    <Circle className="w-5 h-5" />
                  )}
                </button>
                <div className="min-w-0">
                  <div className={`text-xs font-bold truncate ${place.visited ? 'line-through text-slate-600' : 'text-slate-800'}`}>
                    {place.name}
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1.5 truncate">
                    <span>{place.category}</span>
                    {place.rating && (
                      <span className="flex items-center gap-0.5 text-amber-500 font-semibold">
                        ★ {place.rating}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                place.visited 
                  ? 'bg-emerald-600 text-white' 
                  : 'bg-slate-100 text-slate-500'
              }`}>
                {place.visited ? 'Visitado' : 'A visitar'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
