# Credit Optimizer — Visualização da Fronteira Eficiente

**Ponderada de Visualização UX · Módulo 6 · Inteli**  
Ferramenta interativa de análise de risco × retorno por cluster de clientes para o **Banco Pan**.

---

## Esboço Original

O projeto partiu de um rascunho feito à mão que capturou os três pilares da ideia antes de qualquer linha de código:

![Esboço da ideia](esbocoPonderada.jpeg)

O rascunho define:

- **Eixos:** PD (Probabilidade de Inadimplência) no eixo Y e Interchange (Receita) no eixo X — relação inversa esperada entre risco e retorno.
- **Clusters como bolhas:** cada grupo de clientes é um círculo; o tamanho representa o volume de clientes do cluster.
- **Curva de tendência:** linha suave que acompanha a dispersão dos pontos, evidenciando o padrão geral do portfólio.
- **Interatividade planejada em duas frentes:**
  - *"Clicar e mostrar informação"* → tooltip ao hover + painel de edição ao clicar.
  - *"Mover o grid como um mapa"* → navegação pan/zoom estilo Google Maps.

A implementação em p5.js seguiu esse esboço à risca, adicionando a camada de edição em tempo real.

---

## Contexto do Projeto

O **Credit Optimizer** é uma ferramenta interna do Banco Pan voltada para analistas de crédito. Seu objetivo é apoiar decisões de **ajuste de limite de crédito** com base na relação entre:

| Variável | Significado |
|---|---|
| **PD (%)** | Probabilidade de Inadimplência — risco do cluster |
| **Receita de Interchange (R$)** | Retorno gerado pelo cluster via transações |
| **Volume** | Número de clientes no cluster |
| **Status** | Classificação operacional: Oportunidade, Manutenção ou Risco |

A visualização ajuda a responder: *"Quais clusters oferecem o melhor retorno para o menor risco?"* — essa resposta é a **Fronteira Eficiente**.

---

## Funcionalidades

### 1. Mapa de Dispersão Interativo (Bubble Chart)

Cada cluster é representado por uma bolha no plano cartesiano PD × Interchange:

- **Posição X** → Probabilidade de Inadimplência (0% a 10%)
- **Posição Y** → Receita de Interchange (R$0 a R$6.000)
- **Tamanho da bolha** → Volume de clientes (escala proporcional)
- **Cor** → Status do cluster

| Cor | Status |
|---|---|
| Verde `#10B981` | Alta Oportunidade |
| Amarelo `#F59E0B` | Manutenção |
| Vermelho `#EF4444` | Risco Elevado |

---

### 2. Navegação Pan / Zoom (estilo Google Maps)

Inspirado diretamente pela nota do esboço *"mover o grid como um mapa"*:

| Ação | Resultado |
|---|---|
| Arrastar (drag) | Desloca o mapa em qualquer direção |
| Scroll do mouse | Zoom centrado na posição do cursor |
| Duplo clique | Reseta para a visão original (zoom 1×, pan zero) |

O zoom é ancorado no ponto sob o cursor (comportamento idêntico ao Google Maps), garantindo que o ponto de interesse permaneça fixo na tela enquanto o restante do mapa escala ao redor.

O nível de zoom atual é exibido em um pill no canto superior direito do canvas. Quando o mapa está deslocado, um hint *"Duplo clique para reiniciar"* aparece na borda inferior.

Todo o conteúdo do gráfico (grid, eixos, bolhas, curvas, labels) se move junto. Os elementos da página (header, legenda, card) permanecem fixos.

---

### 3. Tooltip de Hover

Ao passar o mouse sobre uma bolha, um card flutuante exibe:

- Nome do cluster
- PD exato
- Receita de Interchange
- Volume de clientes
- Indicação *"Clique para editar"*

O card se posiciona automaticamente para não sair dos limites do canvas e não sobrepõe o painel de edição quando aberto.

---

### 4. Painel de Edição em Tempo Real

Inspirado pela nota do esboço *"clicar e mostrar informação"* — e expandido para edição:

**Como usar:** clique em qualquer bolha → painel desliza da direita sobre o canvas.

O painel oferece:

- **Slider + input numérico para PD (%):** o cluster se move horizontalmente no gráfico em tempo real enquanto o slider é arrastado.
- **Slider + input numérico para Receita (R$):** o cluster se move verticalmente em tempo real.
- **Seletor de status:** três opções com cor de destaque; a bolha muda de cor instantaneamente.
- **Botão "Restaurar valores originais":** reverte todas as edições para os dados iniciais.

Enquanto um cluster está selecionado, ele exibe um **anel pulsante animado** e um badge de identificação no canto superior esquerdo do canvas.

Ao editar qualquer cluster, a **Fronteira Eficiente** e a **Curva de Tendência** são recalculadas e redesenhadas automaticamente.

---

### 5. Fronteira Eficiente

Linha tracejada índigo que conecta os clusters **Pareto-eficientes** — aqueles para os quais não existe outro cluster com PD simultaneamente menor **e** receita simultaneamente maior.

**Algoritmo:**
1. Ordena os clusters por PD crescente.
2. Percorre a lista mantendo o maior valor de receita encontrado até o momento.
3. Adiciona à fronteira apenas clusters cuja receita supera o máximo anterior.

Isso identifica o conjunto de clusters que formam o *trade-off ótimo* do portfólio.

---

### 6. Curva de Tendência (Regressão Polinomial)

Linha contínua violeta que representa a tendência geral da dispersão de todos os clusters, calculada por **regressão polinomial de grau 2** (mínimos quadrados).

O sistema resolve as equações normais via **eliminação gaussiana com pivotamento parcial**, sem dependência de bibliotecas externas de álgebra linear. A curva é recalculada automaticamente quando qualquer cluster é editado.

---

## Arquitetura do Código

```
PonderadaVisualizacaoUX/
├── index.html        # Layout, CSS, painel de edição e event listeners HTML
├── sketch.js         # Lógica p5.js: renderização, interação, matemática
└── esbocoPonderada.jpeg  # Rascunho original do conceito
```

### `sketch.js` — Estrutura interna

```
Constantes
  DATA[]          → 13 clusters com pd, receita, volume, status
  COLORS{}        → Paleta de cores do Banco Pan
  W, H, PAD_*     → Dimensões e margens do canvas
  X_MIN/MAX       → Domínio do eixo PD (0–10%)
  Y_MIN/MAX       → Domínio do eixo Receita (0–6000)

Estado global
  panX, panY, zoom          → Estado de navegação do mapa
  isDragging, dragMoved     → Distingue click de drag
  clusters[], frontier[]    → Dados em memória
  regrCoeffs[]              → Coeficientes da regressão
  selectedCluster           → Cluster sendo editado

Transforms (espaço de coordenadas)
  dataToWorld(pd, receita)  → Converte dados → canvas px
  worldToScreen(wx, wy)     → Aplica pan/zoom → px na tela
  screenToWorld(sx, sy)     → Inversa (para detecção de hover/click)

Classe ClusterBubble
  computePosition()         → Atualiza wx, wy, wr a partir de pd/receita/volume
  checkHover()              → Detecção por distância euclidiana no espaço-mundo
  draw()                    → Renderiza no espaço-mundo (dentro do push/transform/pop)
  drawTooltip()             → Renderiza no espaço-tela (após pop)

Funções de desenho (espaço-mundo)
  drawGrid()                → Linhas de grade e labels dos eixos
  drawAxes()                → Eixos com títulos
  drawFrontier()            → Linha tracejada da Fronteira Eficiente
  drawTrendCurve()          → Curva de regressão quadrática

Funções de desenho (espaço-tela)
  drawHUD()                 → Pill de zoom, hint de reset, badge de edição

Interação p5.js
  mousePressed/Dragged/Released  → Pan com threshold para distinguir click
  mouseWheel                     → Zoom ancorado no cursor
  doubleClicked                  → Reset da visão

Comunicação HTML ↔ p5
  selectCluster(c)    → Abre o painel e seleciona o cluster
  deselectCluster()   → Fecha o painel
  recomputeAll()      → Recalcula fronteira e regressão
```

### Espaços de Coordenadas

O projeto usa três espaços distintos para separar responsabilidades:

```
Espaço de dados    pd ∈ [0,10]    receita ∈ [0,6000]
        ↓  dataToWorld()
Espaço-mundo       x ∈ [0,836]    y ∈ [0,520]   (canvas sem pan/zoom)
        ↓  worldToScreen()  /  push→translate→scale→pop
Espaço-tela        pixels reais visíveis pelo usuário
```

Desenhos dentro do bloco `push/translate(pan)/scale(zoom)/pop` ficam no espaço-mundo e se movem com o mapa. Tooltips e HUD são desenhados após o `pop()`, em espaço-tela, e permanecem fixos na tela.

`strokeWeight(t / zoom)` e `textSize(s / zoom)` compensam a escala para que traços e textos mantenham espessura visual constante em qualquer nível de zoom.

---

## Decisões de Design

### Por que p5.js?
p5.js oferece o ciclo `setup/draw` ideal para visualizações com estado animado. O loop de 60fps permite animações suaves (pulso de seleção, lerp de alpha) sem gerenciar requestAnimationFrame manualmente.

### Por que o painel sobrepõe o canvas?
Seguindo a convenção de mapas interativos (Google Maps, Mapbox), o painel lateral desliza *sobre* o mapa em vez de redimensioná-lo. Isso preserva o contexto visual — o usuário vê o cluster sendo editado se mover enquanto ajusta os sliders.

### Por que recalcular fronteira e regressão em cada edição?
O custo é O(n log n) para a fronteira e O(n × d²) para a regressão com n=13 clusters e grau d=2 — imperceptível. Recalcular em tempo real mantém a consistência visual e reforça o caráter exploratório da ferramenta.

### Distinção click × drag
Um `mouseReleased` só dispara a seleção de cluster se o mouse se deslocou menos de 5px desde o `mousePressed` (`DRAG_THRESH = 5`). Acima disso, o gesto é tratado como pan.

---

## Paleta de Cores (Banco Pan)

| Token | Hex | Uso |
|---|---|---|
| Surface-dim | `#F8F9FE` | Background da página e canvas |
| Oportunidade | `#10B981` | Clusters de baixo risco e alta receita |
| Manutenção | `#F59E0B` | Clusters em zona intermediária |
| Risco | `#EF4444` | Clusters de alto risco |
| Fronteira | `#6366F1` | Linha da Fronteira Eficiente |
| Tendência | `#8B5CF6` | Curva de regressão |
| Grid | `#E5E7EB` | Linhas de grade |
| Eixos | `#C4C8D0` | Linhas dos eixos |
| Labels | `#6B7280` | Texto dos eixos |

---

## Autor

João Freitas · Inteli — Instituto de Tecnologia e Liderança  
Módulo 6 · UX & Creative Coding · 2025
