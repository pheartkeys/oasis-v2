import {
  buildLocalLanguageTaxiCard, buildMultilingualAllergyCard, decodeGdsPnrText, executeMcpToolCall,
  generateDeterministicQrSvg, MCP_TOOL_CATALOG,
  type AgentExecutionMode, type AxisKey, type ComposerTargetId, type CrdtActor, type DisruptionKind,
  type McpCallResult, type McpExecutionContext, type McpToolDefinition, type McpToolHandler,
  type SalienceDimensionKey, type SubTriggerId, type TierXExtractionResult, type TraitId,
  type VelocityMode, type ViewMode,
} from '@oasis/shared';
import { postBridgedCardComment, shareCardToTarget, toCardTokenPayload } from '../components/composer/cardChatBridge';
import { ingestOmnichannelPayload } from '../components/composer/omnichannelIntake';
import { defaultOfflineVault } from '../pwa/offlineVault';
import { telemetryQueue } from '../runtime/telemetryQueue';
import { useTripRegistryStore } from '../runtime/tripRegistry';
import { useGovernanceUiStore } from '../state/useGovernanceUiStore';
import { useLayer4Store } from '../state/useLayer4Store';
import { useLayer5Store } from '../state/useLayer5Store';
import { useLayer6Store } from '../state/useLayer6Store';
import { useLayer9Store } from '../state/useLayer9Store';
import { useSpatialStore } from '../state/useSpatialStore';

export interface WindowMcpApi {
  listTools: () => readonly McpToolDefinition[];
  callTool: (name: string, args?: Record<string, unknown>) => Promise<McpCallResult>;
  getExecutionMode: () => AgentExecutionMode;
  setExecutionMode: (mode: AgentExecutionMode) => void;
}

declare global {
  interface Window { __OASIS_MCP__?: WindowMcpApi; }
}

const mcpHandler: McpToolHandler = async (toolName, args, ctx) => {
  const sp = useSpatialStore.getState();
  const reg = useTripRegistryStore.getState();
  const gov = useGovernanceUiStore.getState();
  const rt = reg.getActiveRuntime();

  switch (toolName) {
    case 'set_spatial_axes':
      sp.setAxes(args.xAxis as AxisKey, args.yAxis as AxisKey, 'ai_mcp');
      if (typeof args.effectiveCostMode === 'boolean' && args.effectiveCostMode !== sp.effectiveCostMode) {
        sp.toggleEffectiveCostMode('ai_mcp');
      }
      return { xAxis: args.xAxis, yAxis: args.yAxis };
    case 'pan_camera':
      sp.setCamera({ ...sp.camera, x: Number(args.worldX), y: Number(args.worldY) });
      return { camera: useSpatialStore.getState().camera };
    case 'zoom_camera': {
      const raw = typeof args.scale === 'number' ? args.scale : sp.camera.scale + Number(args.stepDirection ?? 1) * 0.22;
      const scale = Math.max(0.35, Math.min(3.2, raw));
      sp.setCamera({ ...sp.camera, scale });
      sp.setCommittedScale(scale);
      return { scale };
    }
    case 'search_catalog':
      sp.updateFilters({
        query: String(args.query ?? ''),
        ...(typeof args.maxPrice === 'number' ? { maxPrice: args.maxPrice } : {}),
        ...(typeof args.onlyStepFree === 'boolean' ? { onlyStepFree: args.onlyStepFree } : {}),
        ...(typeof args.onlyCabinPetOk === 'boolean' ? { onlyCabinPetOk: args.onlyCabinPetOk } : {}),
      }, 'ai_mcp');
      if (args.searchMode === 'reflow' || args.searchMode === 'spotlight') sp.setSearchMode(args.searchMode, 'ai_mcp');
      return { matchedCount: useSpatialStore.getState().layout.matchedCount };
    case 'compare_items':
      sp.openCompareOverlay((args.itemIds as unknown[]).map(String));
      return { compareItemIds: args.itemIds };
    case 'clear_compare':
      sp.closeCompareOverlay();
      useSpatialStore.setState({ compareTrayIds: [] });
      return { cleared: true };
    case 'get_salience_policy': {
      const l4 = useLayer4Store.getState();
      const ctxL4 = l4.getContext();
      return { saliencePolicy: sp.saliencePolicy, compiledMeta: ctxL4.compiledMeta, emaTendencies: ctxL4.emaTendencies };
    }
    case 'nudge_salience_weight': {
      const delta = Math.max(-0.25, Math.min(0.25, Number(args.delta)));
      useLayer4Store.getState().nudgeSalienceWeight(args.dimension as SalienceDimensionKey, delta, 'ai_mcp');
      return { dimension: args.dimension, delta, policy: useSpatialStore.getState().saliencePolicy };
    }
    case 'explain_tile_salience': {
      const itemId = String(args.itemId);
      const item = sp.items.find((i) => i.id === itemId);
      const rect = sp.layout.rectsById[itemId];
      const finding = useLayer4Store.getState().getContext().scoutFindings[itemId] ?? null;
      return {
        itemId,
        found: Boolean(item),
        attributions: rect?.attributions ?? [],
        portfolioRole: rect?.portfolioRole ?? null,
        effectiveCost: item?.effectiveCost ?? null,
        scoutFinding: finding,
      };
    }
    case 'set_trip_dna': {
      const nextDna = {
        ...rt.tripDna,
        ...(typeof args.velocityMode === 'string' ? { velocityMode: args.velocityMode as VelocityMode } : {}),
        ...(Array.isArray(args.activeTraits) ? { activeTraits: args.activeTraits.map(String) as TraitId[] } : {}),
        ...(Array.isArray(args.subTriggers) ? { subTriggers: args.subTriggers.map(String) as SubTriggerId[] } : {}),
        tripConstitution: { ...rt.tripDna.tripConstitution, ...(Array.isArray(args.goals) ? { goals: args.goals.map(String) } : {}) },
      };
      rt.tripDna = nextDna;
      useSpatialStore.setState({ tripDna: nextDna });
      return { tripDna: nextDna };
    }
    case 'pin_to_trip': {
      const item = sp.items.find((i) => i.id === String(args.itemId));
      if (!item) return { pinned: false };
      sp.pinTripSegment(
        item,
        {
          checkIn: typeof args.checkIn === 'string' ? args.checkIn : undefined,
          checkOut: typeof args.checkOut === 'string' ? args.checkOut : undefined,
          guests: typeof args.guests === 'number' ? args.guests : undefined,
        },
        'ai_mcp',
      );
      return { pinned: true, itemId: item.id };
    }
    case 'guide_highlight': {
      const ids = (args.itemIds as unknown[]).map(String).slice(0, 6);
      gov.setGuideHighlights(ids, typeof args.rationale === 'string' ? args.rationale : 'MCP Spotlight');
      return { highlightedIds: ids };
    }
    case 'clear_guide':
      gov.clearGuideHighlights();
      return { cleared: true };
    case 'get_visible_tiles': {
      const limit = Math.max(1, Math.min(50, Number(args.limit ?? 12)));
      return { lodStage: sp.lodStage, tiles: sp.items.slice(0, limit).map((i) => ({ id: i.id, title: i.title, effectiveCost: i.effectiveCost })) };
    }
    case 'cast_vote':
      rt.multiDoc.castVote(ctx.actor, String(args.itemId), args.vote as 'upvote' | 'veto' | 'clear');
      gov.bumpThreadRevision();
      return { itemId: args.itemId, vote: args.vote };
    case 'add_card_comment': {
      const item = sp.items.find((i) => i.id === String(args.itemId));
      if (item) return { commentId: postBridgedCardComment(rt, ctx.actor, item, String(args.body)).comment.id };
      const cmt = rt.multiDoc.addCardComment(ctx.actor, String(args.itemId), String(args.body));
      gov.bumpThreadRevision();
      return { commentId: cmt.id };
    }
    case 'submit_private_constraint': {
      const cap = Number(args.maxNightlyUsd);
      rt.multiDoc.sendDirectMessage(ctx.actor, '@oasis', { body: String(args.privateNote ?? 'Comfort cap'), whisperCapUsd: cap });
      const derived = rt.multiDoc.getPublicSnapshot().anonymousComfortCap ?? cap;
      const oasisBot: CrdtActor = { peerId: '@oasis', displayName: '@oasis', role: 'Organizer', archetype: ctx.actor.archetype };
      rt.multiDoc.appendChannelMessage(oasisBot, '#trip-general', {
        body: `Group comfort envelope calibrated to $${derived}/night via confidential Shuttle Diplomacy.`,
        authorKind: 'bot',
        authorName: '@oasis',
      });
      gov.bumpThreadRevision();
      return { anonymousComfortCap: derived };
    }
    case 'mediate_group_split': {
      const res = useLayer5Store.getState().runDeadlockResolution(String(args.campA), String(args.campB));
      return { campA: args.campA, campB: args.campB, guideHighlightIds: res.guideHighlightIds, splitAndRejoin: res.splitAndRejoin };
    }
    case 'set_agent_execution_mode':
      gov.setAgentExecutionMode(args.mode as AgentExecutionMode);
      return { mode: args.mode };
    case 'send_room_message': {
      const target = String(args.target) as ComposerTargetId;
      const item = typeof args.itemId === 'string' ? sp.items.find((i) => i.id === args.itemId) : undefined;
      if (item) shareCardToTarget(rt, ctx.actor, item, target, String(args.body));
      else if (target.startsWith('dm:')) rt.multiDoc.sendDirectMessage(ctx.actor, target.slice(3), { body: String(args.body) });
      else rt.multiDoc.appendChannelMessage(ctx.actor, '#trip-general', { body: String(args.body) });
      gov.bumpThreadRevision();
      return { target, delivered: true };
    }
    case 'ingest_shared_media': {
      const res = ingestOmnichannelPayload({
        sourceKind: args.sourceKind as TierXExtractionResult['sourceKind'],
        rawText: String(args.rawText),
        sourceUrl: typeof args.sourceUrl === 'string' ? args.sourceUrl : undefined,
      });
      return { createdCount: res.createdItems.length, itemIds: res.createdItems.map((i) => i.id), tokens: res.createdItems.map(toCardTokenPayload) };
    }
    case 'trigger_scout_audit': {
      const ids = (args.itemIds as unknown[]).map(String);
      const l4 = useLayer4Store.getState();
      const findings = ids
        .map((id) => sp.items.find((i) => i.id === id))
        .filter((it): it is NonNullable<typeof it> => Boolean(it))
        .map((it) => l4.runScoutAudit(it));
      const scoutBot: CrdtActor = { peerId: '@scout', displayName: '@scout', role: 'Organizer', archetype: ctx.actor.archetype };
      rt.multiDoc.appendChannelMessage(scoutBot, '#trip-general', {
        body: `@scout distilled ${findings.length} tile(s) (<=900 tok/page via Tier X sandbox).`,
        authorKind: 'bot',
        authorName: '@scout',
      });
      gov.bumpThreadRevision();
      return { auditedItemIds: ids, findingsCount: findings.length };
    }
    case 'set_view_mode': {
      const mode = args.mode as ViewMode;
      reg.setViewMode(mode);
      if (mode === 'on_trip') {
        void defaultOfflineVault.cacheOnTripBundle({
          tripId: rt.tripId,
          cachedAt: Date.now(),
          qrPasses: sp.tripSegments.map((seg) => {
            const qr = generateDeterministicQrSvg(`OASIS-${seg.id}`);
            return { segmentId: seg.id, title: seg.title, qrCode: qr.code, svgMarkup: qr.svgMarkup };
          }),
          taxiCards: sp.tripSegments.map((seg) => ({
            segmentId: seg.id,
            card: buildLocalLanguageTaxiCard(seg.location, seg.title),
          })),
          allergyCard: buildMultilingualAllergyCard(['tree nuts', 'shellfish']),
          vectorRouteCoords: sp.tripSegments.map((seg, idx) => ({
            segmentId: seg.id, title: seg.title, lat: 20.9 + idx * 0.02, lng: -156.68 + idx * 0.02,
          })),
        });
      }
      return { viewMode: mode };
    }
    case 'toggle_vector_map':
      if (typeof args.enabled !== 'boolean' || args.enabled !== reg.routeMapMode) reg.toggleRouteMapMode();
      return { routeMapMode: useTripRegistryStore.getState().routeMapMode };
    case 'set_now_locked':
      if (args.enabled) reg.setViewMode('on_trip');
      useLayer5Store.getState().setNowLocked(Boolean(args.enabled));
      return { nowLocked: Boolean(args.enabled) };
    case 'simulate_disruption': {
      const kind = String(args.kind) as DisruptionKind;
      const delayMin = typeof args.delayMinutes === 'number' ? args.delayMinutes : 165;
      const bundle = useLayer5Store.getState().triggerDisruption(kind, delayMin);
      reg.pushBackgroundWatcherAlert(rt.tripId, { kind: 'churn_match', message: `Disruption (${kind}): ${bundle.headline}` });
      return { kind, headline: bundle.headline, rippleCount: bundle.rippleChain.length, audibles: ['audible_a', 'audible_b'] };
    }
    case 'apply_audible': {
      const res = useLayer5Store.getState().applyAudibleOption(String(args.audibleId) as 'audible_a' | 'audible_b');
      return res;
    }
    case 'toggle_advisor_backstage': {
      const visible = Boolean(args.visible);
      const l6 = useLayer6Store.getState();
      reg.setViewMode(visible ? 'advisor_pro' : 'planning');
      l6.setClientFrontstagePreview(!visible);
      return { backstageVisible: visible, clientFrontstagePreview: !visible };
    }
    case 'decode_gds_pnr': {
      const pnrText = String(args.pnrText ?? '');
      const decoded = args.importToDock === false
        ? decodeGdsPnrText(pnrText, rt.tripId)
        : useLayer6Store.getState().decodeAndImportPnr(pnrText, true);
      return {
        recordLocator: decoded.recordLocator,
        passengers: decoded.passengers,
        airLegCount: decoded.airLegs.length,
        hotelLegCount: decoded.hotelLegs.length,
        importedSegmentCount: decoded.segments.length,
      };
    }
    case 'get_mission_control_alerts': {
      const l6 = useLayer6Store.getState();
      const disrupted = l6.portfolioClients.filter((c) => c.status !== 'nominal');
      return {
        tripId: rt.tripId,
        alerts: rt.watcherAlerts,
        portfolioCount: l6.portfolioClients.length,
        disruptedClients: disrupted.map((c) => ({ clientTripId: c.clientTripId, clientName: c.clientName, status: c.status, riskScore: c.riskScore })),
        pendingAutopilotCount: l6.autopilotActions.filter((a) => a.status === 'staged_advisor_approval').length,
      };
    }
    case 'approve_supervised_autopilot': {
      const actionId = String(args.actionId ?? '');
      const res = useLayer6Store.getState().approveAutopilotActionAsAdvisor(actionId, typeof args.tier3ApprovalToken === 'string' ? args.tier3ApprovalToken : undefined);
      return { actionId, ...res };
    }
    default:
      return {};
  }
};

export function createWindowMcpApi(): WindowMcpApi {
  return {
    listTools: () => MCP_TOOL_CATALOG,
    getExecutionMode: () => useGovernanceUiStore.getState().agentExecutionMode,
    setExecutionMode: (mode) => useGovernanceUiStore.getState().setAgentExecutionMode(mode),
    callTool: async (name, args = {}) => {
      const reg = useTripRegistryStore.getState();
      const user = reg.getActiveUser();
      const rt = reg.getActiveRuntime();
      const gov = useGovernanceUiStore.getState();
      const context: McpExecutionContext = {
        tripId: rt.tripId,
        actor: { peerId: user.id, displayName: user.name, role: user.role, archetype: reg.activeArchetype },
        executionMode: gov.agentExecutionMode,
        targetSurface: reg.viewMode === 'advisor_pro' ? 'advisor_backstage' : 'client_frontstage',
      };
      const result = await executeMcpToolCall({ toolName: name, args, context, handler: mcpHandler });
      if (result.status === 'dry_run_preview' && result.ghostDiff) {
        useLayer9Store.getState().recordDryRunDiff(result.ghostDiff);
      }
      if (result.status === 'tier3_human_gate_required') {
        gov.recordTier3Gate({ id: result.approvalRequestId ?? `tier3-${Date.now()}`, toolName: name, reason: result.message });
      }
      telemetryQueue.record('mcp_tool_called', { toolName: name, status: result.status, mode: context.executionMode });
      return result;
    },
  };
}

export function mountWindowMcpBridge(): WindowMcpApi {
  const api = createWindowMcpApi();
  if (typeof window !== 'undefined') window.__OASIS_MCP__ = api;
  return api;
}
