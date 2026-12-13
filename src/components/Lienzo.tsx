"use client";

import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  useNodesState,
  useReactFlow,
  type Edge,
} from "@xyflow/react";
import { useEffect, useMemo } from "react";
import type { Brief } from "@/lib/brief";
import { posiciones, SLIDE_H, SLIDE_W, type EstadoLienzo } from "@/lib/lienzo";
import { SlideNode, type NodoSlide } from "./SlideNode";

const tiposDeNodo = { slide: SlideNode };

export function Lienzo({
  estado,
  paleta,
  parciales,
  seguir,
  interactiva,
  fuenteLista,
  alElegir,
  alSoltar,
  verTodo,
}: {
  estado: EstadoLienzo;
  paleta: Brief["paleta"];
  parciales: Record<string, string>;
  seguir: boolean;
  interactiva: string | null;
  fuenteLista: boolean;
  alElegir: (id: string) => void;
  alSoltar: () => void;
  verTodo: number;
}) {
  const { fitView } = useReactFlow();

  const derivados = useMemo<NodoSlide[]>(() => {
    const pos = posiciones(estado);
    return estado.orden.map((id) => ({
      id,
      type: "slide" as const,
      position: pos[id],
      width: SLIDE_W,
      height: SLIDE_H,
      draggable: false,
      selectable: false,
      data: {
        slide: estado.slides[id],
        paleta,
        actual: estado.actual === id,
        interactiva: interactiva === id,
        parcial: parciales[id] ?? null,
        fuenteLista,
      },
    }));
  }, [estado, paleta, parciales, interactiva, fuenteLista]);

  const [nodos, setNodos, alCambiarNodos] = useNodesState<NodoSlide>([]);
  useEffect(() => {
    // Se conserva lo que midió React Flow (measured) y se pisan posición y datos.
    setNodos((prev) => {
      const porId = new Map(prev.map((n) => [n.id, n]));
      return derivados.map((n) => ({ ...porId.get(n.id), ...n }));
    });
  }, [derivados, setNodos]);

  const aristas = useMemo<Edge[]>(() => {
    const porTema = new Map<string, string>();
    const lista: Edge[] = [];
    for (const id of estado.orden) {
      const tema = estado.slides[id].tema;
      const anterior = porTema.get(tema);
      if (anterior) {
        lista.push({
          id: `${anterior}-${id}`,
          source: anterior,
          target: id,
          style: { stroke: "rgba(190,172,255,.35)", strokeWidth: 3, strokeDasharray: "8 10" },
        });
      }
      porTema.set(tema, id);
    }
    return lista;
  }, [estado]);

  // Cámara: sigue a la slide actual (o vuelve a ella cuando su versión rica aparece).
  const actual = estado.actual;
  const ricaActual = actual ? estado.slides[actual]?.rica.estado : null;
  useEffect(() => {
    if (!seguir || !actual) return;
    const t = setTimeout(() => {
      void fitView({ nodes: [{ id: actual }], duration: 900, padding: 0.2, maxZoom: 1.6 });
    }, 80);
    return () => clearTimeout(t);
  }, [actual, ricaActual, seguir, fitView, nodos.length]);

  useEffect(() => {
    if (verTodo === 0) return;
    void fitView({ duration: 900, padding: 0.1 });
  }, [verTodo, fitView]);

  return (
    <ReactFlow
      nodes={nodos}
      edges={aristas}
      onNodesChange={alCambiarNodos}
      nodeTypes={tiposDeNodo}
      onNodeClick={(_, n) => {
        alElegir(n.id);
        void fitView({ nodes: [{ id: n.id }], duration: 700, padding: 0.06, maxZoom: 1.6 });
      }}
      onPaneClick={alSoltar}
      minZoom={0.05}
      maxZoom={2.5}
      proOptions={{ hideAttribution: true }}
      nodesConnectable={false}
      fitView
    >
      <Background variant={BackgroundVariant.Dots} gap={36} size={1.4} color="rgba(245,244,242,.12)" />
      <MiniMap
        pannable
        zoomable
        nodeColor={(n) => ((n as NodoSlide).data?.actual ? "#8455FF" : "#4B28BE")}
        maskColor="rgba(16,16,20,.75)"
        style={{ background: "#1B1B22" }}
      />
    </ReactFlow>
  );
}
