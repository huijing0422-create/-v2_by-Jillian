import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createRoot } from 'react-dom/client';

declare const jspdf: any;

type Tool = 'pan' | 'select' | 'brush' | 'text';
type SaveFormat = 'png' | 'jpg' | 'svg' | 'pdf';

interface ImageLayer {
  type: 'image';
  id: string;
  name: string;
  image: HTMLImageElement;
  x: number; // world coordinates
  y: number; // world coordinates
  width: number;
  height: number;
  rotation: number; // in radians
  visible: boolean;
  locked: boolean;
  groupedFrom?: string[]; // IDs of layers merged into this one
}

interface TextLayer {
    type: 'text';
    id: string;
    name: string;
    text: string;
    x: number;
    y: number;
    fontSize: number;
    fontFamily: string;
    color: string;
    letterSpacing: number;
    rotation: number; // in radians
    // Width and height will be calculated dynamically
    width: number;
    height: number;
    visible: boolean;
    locked: boolean;
}


type Layer = ImageLayer | TextLayer;

// 確認裁切的彈出視窗組件
const ConfirmModal = ({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void; }) => (
    <div className="modal-overlay">
        <div className="modal-content">
            <p>您確定要將選取範圍建立為新圖層嗎？</p>
            <div className="modal-actions">
                <button onClick={onCancel}>取消</button>
                <button onClick={onConfirm} className="confirm-btn">確認</button>
            </div>
        </div>
    </div>
);

// 儲存選項彈出視窗
const SaveModal = ({
    onConfirm,
    onCancel,
    initialWidth,
    initialHeight
}: {
    onConfirm: (options: { width: number; height: number; format: SaveFormat; quality: number; }) => void;
    onCancel: () => void;
    initialWidth: number;
    initialHeight: number;
}) => {
    const [width, setWidth] = useState(initialWidth);
    const [height, setHeight] = useState(initialHeight);
    const [format, setFormat] = useState<SaveFormat>('png');
    const [quality, setQuality] = useState(0.92);
    const [lockAspectRatio, setLockAspectRatio] = useState(true);
    const aspectRatio = useRef(initialWidth / initialHeight);

    const handleWidthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newWidth = parseInt(e.target.value, 10) || 0;
        setWidth(newWidth);
        if (lockAspectRatio && aspectRatio.current) {
            setHeight(Math.round(newWidth / aspectRatio.current));
        }
    };

    const handleHeightChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newHeight = parseInt(e.target.value, 10) || 0;
        setHeight(newHeight);
        if (lockAspectRatio && aspectRatio.current) {
            setWidth(Math.round(newHeight * aspectRatio.current));
        }
    };
    
    const toggleLock = () => {
        if (!lockAspectRatio && width > 0 && height > 0) {
            aspectRatio.current = width / height;
        }
        setLockAspectRatio(prev => !prev);
    }
    
    return (
        <div className="modal-overlay">
            <div className="modal-content">
                <h3>儲存影像</h3>
                <div className="form-grid">
                    <div className="form-row">
                        <div className="form-group">
                            <label htmlFor="save-width">寬度 (px)</label>
                            <input id="save-width" type="number" value={width} onChange={handleWidthChange} />
                        </div>
                        <button onClick={toggleLock} className={`aspect-ratio-toggle ${lockAspectRatio ? 'locked' : ''}`} title={lockAspectRatio ? "解鎖長寬比" : "鎖定長寬比"}>
                             {lockAspectRatio ? (
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M12 1.5a5.25 5.25 0 0 0-5.25 5.25v3a3 3 0 0 0-3 3v6.75a3 3 0 0 0 3 3h10.5a3 3 0 0 0 3-3v-6.75a3 3 0 0 0-3-3v-3A5.25 5.25 0 0 0 12 1.5Zm-3.75 5.25v3h7.5v-3a3.75 3.75 0 1 0-7.5 0Z" clipRule="evenodd" /></svg>
                             ) : (
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M18 1.5c2.9 0 5.25 2.35 5.25 5.25v3.75a.75.75 0 0 1-1.5 0V6.75a3.75 3.75 0 1 0-7.5 0v3a3 3 0 0 1 3 3v6.75a3 3 0 0 1-3 3H3.75a3 3 0 0 1-3-3v-6.75a3 3 0 0 1 3-3h9V6.75a5.25 5.25 0 0 1 5.25-5.25Z" /></svg>
                             )}
                        </button>
                        <div className="form-group">
                            <label htmlFor="save-height">高度 (px)</label>
                            <input id="save-height" type="number" value={height} onChange={handleHeightChange} />
                        </div>
                    </div>
                    <div className="form-group">
                        <label htmlFor="save-format">檔案格式</label>
                        <select id="save-format" value={format} onChange={e => setFormat(e.target.value as SaveFormat)}>
                            <option value="png">PNG</option>
                            <option value="jpg">JPG</option>
                            <option value="svg">SVG</option>
                            <option value="pdf">PDF</option>
                        </select>
                    </div>
                    {format === 'jpg' && (
                        <div className="property-item">
                           <label htmlFor="jpg-quality">品質: {Math.round(quality * 100)}%</label>
                           <input type="range" id="jpg-quality" min="0.1" max="1" step="0.01" value={quality} onChange={e => setQuality(parseFloat(e.target.value))} />
                        </div>
                    )}
                </div>
                <div className="modal-actions">
                    <button onClick={onCancel}>取消</button>
                    <button onClick={() => onConfirm({ width, height, format, quality })} className="confirm-btn">下載</button>
                </div>
            </div>
        </div>
    );
};


// 圖層面板組件
const LayerPanel = ({
    layers,
    onDeleteLayer,
    activeLayerId,
    multiSelectedLayerIds,
    onSelectLayer,
    onToggleVisibility,
    onToggleLock,
    onReorderLayers,
    onRenameLayer,
}: {
    layers: Layer[],
    onDeleteLayer: (id: string) => void,
    activeLayerId: string | null,
    multiSelectedLayerIds: Set<string>,
    onSelectLayer: (id: string, e: React.MouseEvent) => void,
    onToggleVisibility: (id: string) => void,
    onToggleLock: (id: string) => void,
    onReorderLayers: (dragIndex: number, dropIndex: number) => void,
    onRenameLayer: (id: string, newName: string) => void,
}) => {
    const dragItem = useRef<number | null>(null);
    const dragOverItem = useRef<number | null>(null);
    const [dropIndicator, setDropIndicator] = useState<{ index: number; position: 'top' | 'bottom' } | null>(null);
    const [renamingInfo, setRenamingInfo] = useState<{ id: string; name: string } | null>(null);


    const handleDragStart = (e: React.DragEvent<HTMLLIElement>, index: number) => {
        dragItem.current = index;
        e.dataTransfer.effectAllowed = 'move';
        setTimeout(() => {
            e.currentTarget.classList.add('dragging');
        }, 0);
    };

    const handleDragOver = (e: React.DragEvent<HTMLLIElement>, index: number) => {
        e.preventDefault();
        if (dragItem.current === null || dragItem.current === index) return;
        
        const isBaseLayer = index === 0;
        const rect = e.currentTarget.getBoundingClientRect();
        const middleY = rect.top + rect.height / 2;
        const position = e.clientY < middleY ? 'top' : 'bottom';

        if (isBaseLayer && position === 'bottom') {
            setDropIndicator(null);
            dragOverItem.current = null;
            return;
        }

        dragOverItem.current = index;
        setDropIndicator({ index, position });
    };

    const handleDrop = (e: React.DragEvent<HTMLLIElement>) => {
        e.preventDefault();
        if (dragItem.current !== null && dragOverItem.current !== null && dropIndicator) {
            const dragIndex = dragItem.current;
            const hoverIndex = dragOverItem.current;
            
            if (dragIndex !== hoverIndex) {
                 let targetIndex = hoverIndex;
                if (dropIndicator.position === 'bottom') {
                    targetIndex += 1;
                }
                
                let dropIndex;
                if (dragIndex < targetIndex) {
                    dropIndex = targetIndex - 1;
                } else {
                    dropIndex = targetIndex;
                }

                if (dropIndex < 1) {
                    dropIndex = 1;
                }
                
                onReorderLayers(dragIndex, dropIndex);
            }
        }
        
        dragItem.current = null;
        dragOverItem.current = null;
        setDropIndicator(null);
    };

    const handleDragEnd = (e: React.DragEvent<HTMLLIElement>) => {
        e.currentTarget.classList.remove('dragging');
        dragItem.current = null;
        dragOverItem.current = null;
        setDropIndicator(null);
    };
    
    const handleDragLeaveList = () => {
        setDropIndicator(null);
    };

    const getLayerThumbnail = (layer: Layer) => {
        if (layer.type === 'image') {
            return <img src={layer.image.src} alt={`Layer ${layer.id}`} className="layer-thumbnail" />;
        }
        if (layer.type === 'text') {
            return <div className="layer-thumbnail text-thumbnail">T</div>
        }
        return <div className="layer-thumbnail" />;
    };

    const handleCommitRename = () => {
        if (renamingInfo && renamingInfo.name.trim()) {
            const originalLayer = layers.find(l => l.id === renamingInfo.id);
            if(originalLayer && originalLayer.name !== renamingInfo.name.trim()) {
                onRenameLayer(renamingInfo.id, renamingInfo.name.trim());
            }
        }
        setRenamingInfo(null);
    };

    const handleRenameKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            handleCommitRename();
        } else if (e.key === 'Escape') {
            setRenamingInfo(null);
        }
    };


    return (
        <div className="layer-panel">
            <h3>圖層</h3>
            <ul onDragOver={(e) => e.preventDefault()} onDragLeave={handleDragLeaveList}>
                {layers.slice().reverse().map((layer, index) => {
                    const originalIndex = layers.length - 1 - index;
                    const isBaseLayer = originalIndex === 0;
                    const isDraggable = !isBaseLayer && !layer.locked;
                    const isSelected = multiSelectedLayerIds.has(layer.id);
                    const isActive = layer.id === activeLayerId;

                    let indicatorClass = '';
                    if (dropIndicator && dropIndicator.index === originalIndex) {
                       indicatorClass = `drop-indicator-${dropIndicator.position}`;
                    }
                    
                    const itemClass = `layer-item ${isActive ? 'active' : ''} ${isSelected ? 'selected' : ''} ${!layer.visible ? 'hidden-layer' : ''} ${indicatorClass}`;
                    
                    const isRenaming = renamingInfo?.id === layer.id;

                    return (
                        <li
                            key={layer.id}
                            className={itemClass}
                            onClick={(e) => onSelectLayer(layer.id, e)}
                            draggable={isDraggable && !isRenaming}
                            onDragStart={(e) => isDraggable && handleDragStart(e, originalIndex)}
                            onDragOver={(e) => handleDragOver(e, originalIndex)}
                            onDrop={handleDrop}
                            onDragEnd={handleDragEnd}
                        >
                            {getLayerThumbnail(layer)}
                            {isRenaming ? (
                                <input
                                    type="text"
                                    value={renamingInfo.name}
                                    onChange={(e) => setRenamingInfo({ ...renamingInfo, name: e.target.value })}
                                    onBlur={handleCommitRename}
                                    onKeyDown={handleRenameKeyDown}
                                    autoFocus
                                    onClick={(e) => e.stopPropagation()}
                                    className="layer-name-input"
                                />
                            ) : (
                                <span onDoubleClick={() => !isBaseLayer && !layer.locked && setRenamingInfo({ id: layer.id, name: layer.name })}>
                                    {layer.name}
                                </span>
                            )}
                            <div className="layer-actions">
                                <button onClick={(e) => { e.stopPropagation(); onToggleVisibility(layer.id); }} className="layer-action-btn" aria-label={layer.visible ? "隱藏圖層" : "顯示圖層"}>
                                    {layer.visible ? (
                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /></svg>
                                    ) : (
                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.243 4.243L6.228 6.228" /></svg>
                                    )}
                                </button>
                                <button onClick={(e) => { e.stopPropagation(); onToggleLock(layer.id); }} className="layer-action-btn" aria-label={layer.locked ? "解鎖圖層" : "鎖定圖層"}>
                                    {layer.locked ? (
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M12 1.5a5.25 5.25 0 0 0-5.25 5.25v3a3 3 0 0 0-3 3v6.75a3 3 0 0 0 3 3h10.5a3 3 0 0 0 3-3v-6.75a3 3 0 0 0-3-3v-3A5.25 5.25 0 0 0 12 1.5Zm-3.75 5.25v3h7.5v-3a3.75 3.75 0 1 0-7.5 0Z" clipRule="evenodd" /></svg>
                                    ) : (
                                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M18 1.5c2.9 0 5.25 2.35 5.25 5.25v3.75a.75.75 0 0 1-1.5 0V6.75a3.75 3.75 0 1 0-7.5 0v3a3 3 0 0 1 3 3v6.75a3 3 0 0 1-3 3H3.75a3 3 0 0 1-3-3v-6.75a3 3 0 0 1 3-3h9V6.75a5.25 5.25 0 0 1 5.25-5.25Z" /></svg>
                                    )}
                                </button>
                                {!isBaseLayer && (
                                    <button
                                        onClick={(e) => { e.stopPropagation(); onDeleteLayer(layer.id); }}
                                        className="layer-action-btn layer-delete-btn"
                                        aria-label="刪除圖層"
                                        disabled={layer.locked}
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                        </svg>
                                    </button>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};

const PropertiesPanel = ({ 
    activeTool, 
    brushOptions, 
    onBrushOptionsChange, 
    activeLayer, 
    onTextLayerChange, 
} : {
    activeTool: Tool;
    brushOptions: { color: string; size: number; opacity: number; };
    onBrushOptionsChange: (prop: string, value: any) => void;
    activeLayer: Layer | undefined;
    onTextLayerChange: (id: string, prop: keyof TextLayer, value: any) => void;
}) => {
    if (activeTool === 'brush') {
        return (
            <div className="properties-panel">
                <h3 className="panel-header"><span>畫筆選項</span></h3>
                <div className="panel-content">
                    <div className="property-item">
                        <label htmlFor="brush-color">顏色</label>
                        <input type="color" id="brush-color" value={brushOptions.color} onChange={e => onBrushOptionsChange('color', e.target.value)} />
                    </div>
                    <div className="property-item">
                        <label htmlFor="brush-size">尺寸: {brushOptions.size}px</label>
                        <input type="range" id="brush-size" min="1" max="100" value={brushOptions.size} onChange={e => onBrushOptionsChange('size', parseInt(e.target.value, 10))} />
                    </div>
                    <div className="property-item">
                        <label htmlFor="brush-opacity">不透明度: {Math.round(brushOptions.opacity * 100)}%</label>
                        <input type="range" id="brush-opacity" min="0" max="1" step="0.01" value={brushOptions.opacity} onChange={e => onBrushOptionsChange('opacity', parseFloat(e.target.value))} />
                    </div>
                </div>
            </div>
        );
    }

    if (activeLayer && activeLayer.type === 'text') {
        return (
            <div className="properties-panel">
                <h3 className="panel-header"><span>文字選項</span></h3>
                <div className="panel-content">
                    <div className="property-item">
                        <label htmlFor="text-color">顏色</label>
                        <input type="color" id="text-color" value={activeLayer.color} onChange={e => onTextLayerChange(activeLayer.id, 'color', e.target.value)} />
                    </div>
                    <div className="property-item">
                        <label htmlFor="font-size">字體大小: {activeLayer.fontSize}px</label>
                        <input type="range" id="font-size" min="8" max="200" value={activeLayer.fontSize} onChange={e => onTextLayerChange(activeLayer.id, 'fontSize', parseInt(e.target.value, 10))} />
                    </div>
                    <div className="property-item">
                        <label htmlFor="letter-spacing">字元間距: {activeLayer.letterSpacing}px</label>
                        <input type="range" id="letter-spacing" min="-5" max="20" step="0.5" value={activeLayer.letterSpacing} onChange={e => onTextLayerChange(activeLayer.id, 'letterSpacing', parseFloat(e.target.value))} />
                    </div>
                </div>
            </div>
        );
    }
    
    return null;
};


const App = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tempDrawingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const [layers, setLayers] = useState<Layer[]>([]);

  const history = useRef<Layer[][]>([[]]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [activeTool, setActiveTool] = useState<Tool>('pan');
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [multiSelectedLayerIds, setMultiSelectedLayerIds] = useState<Set<string>>(new Set());

  const [showLayerPanel, setShowLayerPanel] = useState(true);
  
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveDimensions, setSaveDimensions] = useState({ width: 1920, height: 1080 });

  const [transform, setTransform] = useState({ scale: 1, offsetX: 0, offsetY: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [lastMousePosition, setLastMousePosition] = useState({ x: 0, y: 0 });

  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionRect, setSelectionRect] = useState<{ startX: number; startY: number; endX: number; endY: number; } | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  const [movingLayerInfo, setMovingLayerInfo] = useState<{ id: string; offsetX: number; offsetY: number; } | null>(null);
  const [selectedForResizeId, setSelectedForResizeId] = useState<string | null>(null);
  const [resizingInfo, setResizingInfo] = useState<{
      id: string;
      handle: string;
      startMouseX: number;
      startMouseY: number;
      originalLayer: Layer;
      // For rotation
      layerCenterX: number;
      layerCenterY: number;
      startAngle: number;
  } | null>(null);

  // Brush Tool State
  const [brushOptions, setBrushOptions] = useState({ color: '#333333', size: 10, opacity: 1.0 });
  const [isDrawing, setIsDrawing] = useState(false);
  
  // Text Tool State
  const [editingTextInfo, setEditingTextInfo] = useState<{ id: string; x: number; y: number; text: string; color: string; fontSize: number; letterSpacing: number, scale: number } | null>(null);

  const textMeasureCtx = useRef(document.createElement('canvas').getContext('2d'));

  const getNewLayerName = (layers: Layer[], prefix: string): string => {
      const relevantLayers = layers.filter(l => l.name.startsWith(prefix));
      if (relevantLayers.length === 0) {
          return `${prefix} 1`;
      }
      const maxNum = relevantLayers.reduce((max, l) => {
          const num = parseInt(l.name.replace(prefix, '').trim(), 10);
          return isNaN(num) ? max : Math.max(max, num);
      }, 0);
      return `${prefix} ${maxNum + 1}`;
  }

  const updateTextLayerDimensions = useCallback((layer: TextLayer): TextLayer => {
    const ctx = textMeasureCtx.current;
    if (!ctx) return layer;
    ctx.font = `${layer.fontSize}px ${layer.fontFamily}`;
    
    let totalWidth = 0;
    const lines = layer.text.split('\n');
    let maxWidth = 0;
    
    lines.forEach(line => {
        let lineWidth = 0;
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            const metrics = ctx.measureText(char);
            lineWidth += metrics.width;
            if (i < line.length - 1) {
                lineWidth += layer.letterSpacing;
            }
        }
        if(lineWidth > maxWidth) {
            maxWidth = lineWidth;
        }
    });

    const height = lines.length * layer.fontSize * 1.2; // 1.2 line height estimate

    return { ...layer, width: maxWidth, height };
  }, []);

  const setLayersWithHistory = useCallback((newLayersOrUpdater: React.SetStateAction<Layer[]>) => {
    setLayers(prevLayers => {
      let newLayers = typeof newLayersOrUpdater === 'function'
        ? (newLayersOrUpdater as (prevState: Layer[]) => Layer[])(prevLayers)
        : newLayersOrUpdater;

      newLayers = newLayers.map(layer => {
          if (layer.type === 'text') {
              return updateTextLayerDimensions(layer);
          }
          return layer;
      });

      if (JSON.stringify(newLayers) === JSON.stringify(prevLayers)) return prevLayers;
      
      const newHistory = history.current.slice(0, historyIndex + 1);
      history.current = [...newHistory, newLayers];
      setHistoryIndex(prevIndex => prevIndex + 1);
      return newLayers;
    });
  }, [historyIndex, updateTextLayerDimensions]);

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setLayers(history.current[newIndex]);
    }
  }, [historyIndex]);
  
  const handleRedo = useCallback(() => {
    if (historyIndex < history.current.length - 1) {
        const newIndex = historyIndex + 1;
        setHistoryIndex(newIndex);
        setLayers(history.current[newIndex]);
    }
  }, [historyIndex]);

  const handleDeleteSelectedLayers = useCallback(() => {
    const idsToDelete = new Set(multiSelectedLayerIds);
    if (activeLayerId) {
        idsToDelete.add(activeLayerId);
    }
    if (idsToDelete.size === 0) return;

    const filteredIdsToDelete = Array.from(idsToDelete).filter(id => {
        const layer = layers.find(l => l.id === id);
        if (!layer) return false;
        const isBaseLayer = layers.findIndex(l => l.id === id) === 0;
        return !layer.locked && !isBaseLayer;
    });

    if (filteredIdsToDelete.length === 0) return;

    // Clean up state related to the deleted layers
    const newSelectedForResizeId = selectedForResizeId && !filteredIdsToDelete.includes(selectedForResizeId) ? selectedForResizeId : null;
    setSelectedForResizeId(newSelectedForResizeId);

    const newEditingTextInfo = editingTextInfo && !filteredIdsToDelete.includes(editingTextInfo.id) ? editingTextInfo : null;
    setEditingTextInfo(newEditingTextInfo);
    
    const newLayers = layers.filter(l => !filteredIdsToDelete.includes(l.id));

    // Determine new active layer
    let newActiveLayerId = activeLayerId;
    if (activeLayerId && filteredIdsToDelete.includes(activeLayerId)) {
        newActiveLayerId = newLayers.length > 0 ? newLayers[newLayers.length - 1].id : null;
    }
    setActiveLayerId(newActiveLayerId);

    setMultiSelectedLayerIds(new Set());
    setLayersWithHistory(newLayers);
  }, [layers, activeLayerId, multiSelectedLayerIds, selectedForResizeId, editingTextInfo, setLayersWithHistory]);

  const handleGroupLayers = useCallback(() => {
      if (multiSelectedLayerIds.size < 2) return;
      const layersToGroup = layers.filter(l => multiSelectedLayerIds.has(l.id) && !l.locked && l.visible);
      if (layersToGroup.length < 2) return;

      const idsToGroup = layersToGroup.map(l => l.id);

      const { minX, minY, maxX, maxY } = layersToGroup.reduce((acc, layer) => ({
          minX: Math.min(acc.minX, layer.x),
          minY: Math.min(acc.minY, layer.y),
          maxX: Math.max(acc.maxX, layer.x + layer.width),
          maxY: Math.max(acc.maxY, layer.y + layer.height),
      }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

      const groupWidth = maxX - minX;
      const groupHeight = maxY - minY;
      if (groupWidth <= 0 || groupHeight <= 0) return;

      const groupCanvas = document.createElement('canvas');
      groupCanvas.width = groupWidth;
      groupCanvas.height = groupHeight;
      const ctx = groupCanvas.getContext('2d');
      if (!ctx) return;

      layersToGroup.forEach(layer => {
          ctx.save();
          // Translate to the layer's center relative to the group canvas
          const centerX = (layer.x + layer.width / 2) - minX;
          const centerY = (layer.y + layer.height / 2) - minY;
          ctx.translate(centerX, centerY);
          ctx.rotate(layer.rotation);

          if (layer.type === 'image') {
              ctx.drawImage(layer.image, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
          } else if (layer.type === 'text') {
              ctx.fillStyle = layer.color;
              ctx.font = `${layer.fontSize}px ${layer.fontFamily}`;
              ctx.textBaseline = 'top';
              const lines = layer.text.split('\n');
              lines.forEach((line, lineIndex) => {
                  let currentX = -layer.width / 2;
                  const yPos = -layer.height / 2 + lineIndex * layer.fontSize * 1.2;
                  for (let i = 0; i < line.length; i++) {
                      const char = line[i];
                      ctx.fillText(char, currentX, yPos);
                      currentX += ctx.measureText(char).width + layer.letterSpacing;
                  }
              });
          }
          ctx.restore();
      });

      const groupImage = new Image();
      groupImage.onload = () => {
          setLayersWithHistory(prevLayers => {
              const newGroupLayer: ImageLayer = {
                  id: `group-${Date.now()}`,
                  name: getNewLayerName(prevLayers, '群組'),
                  type: 'image', image: groupImage,
                  x: minX, y: minY, width: groupWidth, height: groupHeight,
                  rotation: 0,
                  visible: true, locked: false, groupedFrom: idsToGroup,
              };

              const newLayers = prevLayers.map(l => idsToGroup.includes(l.id) ? { ...l, visible: false } : l);
              const topIndex = Math.max(...layersToGroup.map(l => prevLayers.indexOf(l)));
              newLayers.splice(topIndex + 1, 0, newGroupLayer);
              
              setActiveLayerId(newGroupLayer.id);
              setMultiSelectedLayerIds(new Set([newGroupLayer.id]));
              return newLayers.filter(l => !idsToGroup.includes(l.id) || !l.visible);
          });
      };
      groupImage.src = groupCanvas.toDataURL();
  }, [layers, multiSelectedLayerIds, setLayersWithHistory]);

  const handleUngroupLayer = useCallback(() => {
      if (!activeLayerId) return;
      const layerToUngroup = layers.find(l => l.id === activeLayerId);
      if (!layerToUngroup || layerToUngroup.type !== 'image' || !layerToUngroup.groupedFrom) return;
      
      const originalIds = layerToUngroup.groupedFrom;
      const newLayers = layers.filter(l => l.id !== layerToUngroup.id)
                              .map(l => originalIds.includes(l.id) ? { ...l, visible: true } : l);

      setLayersWithHistory(newLayers);
      setActiveLayerId(null);
      setMultiSelectedLayerIds(new Set(originalIds));
  }, [layers, activeLayerId, setLayersWithHistory]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }
      
      if ((event.ctrlKey || event.metaKey) && event.key === 'z') {
        event.preventDefault();
        handleUndo();
      } else if ((event.ctrlKey || event.metaKey) && event.key === 'y') {
        event.preventDefault();
        handleRedo();
      } else if (event.key.toLowerCase() === 'x') {
        event.preventDefault();
        setActiveTool('select');
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'g') {
          event.preventDefault();
          if (event.shiftKey) {
              handleUngroupLayer();
          } else {
              handleGroupLayers();
          }
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault();
          handleDeleteSelectedLayers();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleUndo, handleRedo, handleGroupLayers, handleUngroupLayer, handleDeleteSelectedLayers]);

  const worldToScreen = useCallback((worldX: number, worldY: number) => {
    const { offsetX, offsetY, scale } = transform;
    return {
      x: worldX * scale + offsetX,
      y: worldY * scale + offsetY,
    };
  }, [transform]);
  
  const screenToWorld = (screenX: number, screenY: number) => {
    const { offsetX, offsetY, scale } = transform;
    return {
      x: (screenX - offsetX) / scale,
      y: (screenY - offsetY) / scale,
    };
  };

  const getHandlePositions = useCallback((layer: Layer) => {
    const { x, y, width, height, rotation } = layer;
    const centerX = x + width / 2;
    const centerY = y + height / 2;

    const points = {
        topLeft: { x: -width / 2, y: -height / 2 },
        top: { x: 0, y: -height / 2 },
        topRight: { x: width / 2, y: -height / 2 },
        left: { x: -width / 2, y: 0 },
        right: { x: width / 2, y: 0 },
        bottomLeft: { x: -width / 2, y: height / 2 },
        bottom: { x: 0, y: height / 2 },
        bottomRight: { x: width / 2, y: height / 2 },
    };

    const rotatedPoints: { [key: string]: { x: number, y: number } } = {};
    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);

    for (const key in points) {
        const point = points[key as keyof typeof points];
        const rotatedX = point.x * cosR - point.y * sinR;
        const rotatedY = point.x * sinR + point.y * cosR;
        rotatedPoints[key] = worldToScreen(rotatedX + centerX, rotatedY + centerY);
    }

    return rotatedPoints as { [key: string]: { x: number, y: number } };
  }, [worldToScreen]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
    }
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    
    ctx.translate(transform.offsetX * dpr, transform.offsetY * dpr);
    ctx.scale(transform.scale * dpr, transform.scale * dpr);
    
    layers.forEach(layer => {
        if (!layer.visible) return;

        ctx.save();
        // Move to the center of the layer
        ctx.translate(layer.x + layer.width / 2, layer.y + layer.height / 2);
        // Rotate
        ctx.rotate(layer.rotation);
        
        if(layer.type === 'image') {
            ctx.drawImage(layer.image, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
        } else if (layer.type === 'text') {
            ctx.fillStyle = layer.color;
            ctx.font = `${layer.fontSize}px ${layer.fontFamily}`;
            ctx.textBaseline = 'top';
            const lines = layer.text.split('\n');
            lines.forEach((line, lineIndex) => {
                let currentX = -layer.width / 2;
                const yPos = -layer.height / 2 + lineIndex * layer.fontSize * 1.2;
                for (let i = 0; i < line.length; i++) {
                    const char = line[i];
                    ctx.fillText(char, currentX, yPos);
                    currentX += ctx.measureText(char).width + layer.letterSpacing;
                }
            });
        }
        ctx.restore();
    });
    ctx.restore();

    if (selectionRect) {
        ctx.save();
        ctx.fillStyle = 'rgba(0, 100, 255, 0.3)';
        ctx.strokeStyle = 'rgb(0, 100, 255)';
        ctx.lineWidth = 1 * dpr;
        ctx.fillRect(selectionRect.startX, selectionRect.startY, selectionRect.endX - selectionRect.startX, selectionRect.endY - selectionRect.startY);
        ctx.strokeRect(selectionRect.startX, selectionRect.startY, selectionRect.endX - selectionRect.startX, selectionRect.endY - selectionRect.startY);
        ctx.restore();
    }
    
    if (selectedForResizeId) {
        const selectedLayer = layers.find(l => l.id === selectedForResizeId);
        if (selectedLayer && !selectedLayer.locked) {
            ctx.save();
            const handles = getHandlePositions(selectedLayer);
            const handleSize = 8 * dpr;

            ctx.strokeStyle = '#007aff';
            ctx.lineWidth = 2 * dpr;
            ctx.beginPath();
            ctx.moveTo(handles.topLeft.x * dpr, handles.topLeft.y * dpr);
            ctx.lineTo(handles.topRight.x * dpr, handles.topRight.y * dpr);
            ctx.lineTo(handles.bottomRight.x * dpr, handles.bottomRight.y * dpr);
            ctx.lineTo(handles.bottomLeft.x * dpr, handles.bottomLeft.y * dpr);
            ctx.closePath();
            ctx.stroke();

            ctx.fillStyle = 'white';
            ctx.strokeStyle = '#007aff';
            ctx.lineWidth = 1 * dpr;
            Object.values(handles).forEach((pos: {x: number; y: number}) => {
                ctx.fillRect((pos.x * dpr) - handleSize / 2, (pos.y * dpr) - handleSize / 2, handleSize, handleSize);
                ctx.strokeRect((pos.x * dpr) - handleSize / 2, (pos.y * dpr) - handleSize / 2, handleSize, handleSize);
            });
            ctx.restore();
        }
    }


  }, [layers, transform, selectionRect, selectedForResizeId, getHandlePositions]);

  useEffect(() => {
    draw();
  }, [draw]);
  
  useEffect(() => {
    if (editingTextInfo && textInputRef.current) {
        textInputRef.current.focus();
    }
  }, [editingTextInfo]);

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = canvasRef.current;
          if (canvas) {
             const dpr = window.devicePixelRatio || 1;
             if (layers.length === 0) {
                 const baseLayer: ImageLayer = {
                     id: `base-${Date.now()}`,
                     name: '背景',
                     type: 'image',
                     image: img,
                     x: -img.width / 2,
                     y: -img.height / 2,
                     width: img.width,
                     height: img.height,
                     rotation: 0,
                     visible: true,
                     locked: false,
                 };
                 setLayersWithHistory([baseLayer]);
                 setActiveLayerId(baseLayer.id);

                 setTransform({
                    scale: Math.min(
                        (canvas.width / dpr) / img.width, 
                        (canvas.height / dpr) / img.height
                    ) * 0.9,
                    offsetX: (canvas.width / dpr) / 2,
                    offsetY: (canvas.height / dpr) / 2
                 });
             } else {
                 const viewCenterX = (canvas.width / dpr) / 2;
                 const viewCenterY = (canvas.height / dpr) / 2;
                 const worldCenter = screenToWorld(viewCenterX, viewCenterY);
                 
                 setLayersWithHistory(prev => {
                    const newLayer: ImageLayer = {
                         id: `layer-${Date.now()}`,
                         name: getNewLayerName(prev, '圖層'),
                         type: 'image',
                         image: img,
                         x: worldCenter.x - img.width / 2,
                         y: worldCenter.y - img.height / 2,
                         width: img.width,
                         height: img.height,
                         rotation: 0,
                         visible: true,
                         locked: false,
                     };
                     setActiveLayerId(newLayer.id);
                     return [...prev, newLayer];
                 });
             }
          }
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
      event.target.value = '';
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const getCanvasCoordinates = (event: React.MouseEvent<HTMLCanvasElement> | React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left),
      y: (event.clientY - rect.top),
    };
  };
  
  const handleDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
      const { x: screenX, y: screenY } = getCanvasCoordinates(event);
      const worldPos = screenToWorld(screenX, screenY);
      
      let hitLayer: Layer | null = null;
      for (let i = layers.length - 1; i >= 0; i--) {
        const layer = layers[i];
        if (layer.visible) {
            const centerX = layer.x + layer.width / 2;
            const centerY = layer.y + layer.height / 2;
            const translatedX = worldPos.x - centerX;
            const translatedY = worldPos.y - centerY;
            const cosR = Math.cos(-layer.rotation);
            const sinR = Math.sin(-layer.rotation);
            const rotatedX = translatedX * cosR - translatedY * sinR;
            const rotatedY = translatedX * sinR + translatedY * cosR;

            if (
                rotatedX >= -layer.width / 2 && rotatedX <= layer.width / 2 &&
                rotatedY >= -layer.height / 2 && rotatedY <= layer.height / 2
            ) {
              hitLayer = layer;
              break;
            }
        }
      }
      
      if (hitLayer) {
        if (hitLayer.type === 'image' && !hitLayer.locked) {
          setSelectedForResizeId(hitLayer.id);
          setActiveLayerId(hitLayer.id);
        } else if (hitLayer.type === 'text' && !hitLayer.locked) {
           const screenPos = worldToScreen(hitLayer.x, hitLayer.y);
           setEditingTextInfo({
               id: hitLayer.id,
               x: screenPos.x,
               y: screenPos.y,
               text: hitLayer.text,
               color: hitLayer.color,
               fontSize: hitLayer.fontSize,
               letterSpacing: hitLayer.letterSpacing,
               scale: transform.scale
           });
           setActiveLayerId(hitLayer.id);
           setSelectedForResizeId(null);
        }
      } else {
        setSelectedForResizeId(null);
      }
  };

  const handleMouseDown = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x: screenX, y: screenY } = getCanvasCoordinates(event);
    const worldPos = screenToWorld(screenX, screenY);

    if (activeTool === 'brush') {
        setIsDrawing(true);
        if (!tempDrawingCanvasRef.current) {
            tempDrawingCanvasRef.current = document.createElement('canvas');
        }
        const tempCanvas = tempDrawingCanvasRef.current;
        const mainCanvas = canvasRef.current;
        if (mainCanvas) {
            tempCanvas.width = mainCanvas.width;
            tempCanvas.height = mainCanvas.height;
            const ctx = tempCanvas.getContext('2d');
            if (ctx) {
                ctx.clearRect(0, 0, tempCanvas.width, tempCanvas.height);
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.strokeStyle = brushOptions.color;
                ctx.lineWidth = brushOptions.size * transform.scale * (window.devicePixelRatio || 1);
                ctx.globalAlpha = brushOptions.opacity;
                ctx.beginPath();
                ctx.moveTo(screenX * (window.devicePixelRatio || 1), screenY * (window.devicePixelRatio || 1));
            }
        }
        return;
    }

    if (activeTool === 'text') {
        setLayersWithHistory(prev => {
            const newLayer: TextLayer = {
                id: `layer-${Date.now()}`,
                name: getNewLayerName(prev, '文字'),
                type: 'text',
                text: '輸入文字',
                x: worldPos.x,
                y: worldPos.y,
                fontSize: 48,
                fontFamily: 'sans-serif',
                color: '#333333',
                letterSpacing: 0,
                rotation: 0,
                width: 0, height: 0, // Will be calculated
                visible: true,
                locked: false,
            };
            setActiveLayerId(newLayer.id);
            // Immediately enter editing mode after a short delay
            setTimeout(() => {
                const screenPos = worldToScreen(newLayer.x, newLayer.y);
                setEditingTextInfo({
                    id: newLayer.id,
                    x: screenPos.x,
                    y: screenPos.y,
                    text: newLayer.text,
                    color: newLayer.color,
                    fontSize: newLayer.fontSize,
                    letterSpacing: newLayer.letterSpacing,
                    scale: transform.scale
                });
            }, 100);
            return [...prev, newLayer];
        });
        setActiveTool('pan');
        return;
    }

    if (activeTool === 'pan') {
      const handleHitSize = 8;
      
      if (selectedForResizeId) {
        const layer = layers.find(l => l.id === selectedForResizeId);
        if(layer && !layer.locked) {
            const handles = getHandlePositions(layer);
            for (const [handleName, handlePos] of Object.entries(handles)) {
              const pos = handlePos as { x: number; y: number };
              if (
                screenX >= pos.x - handleHitSize && screenX <= pos.x + handleHitSize &&
                screenY >= pos.y - handleHitSize && screenY <= pos.y + handleHitSize
              ) {
                const layerCenterX = layer.x + layer.width / 2;
                const layerCenterY = layer.y + layer.height / 2;
                const startAngle = Math.atan2(worldPos.y - layerCenterY, worldPos.x - layerCenterX);
                setResizingInfo({
                  id: layer.id,
                  handle: handleName as string,
                  startMouseX: worldPos.x,
                  startMouseY: worldPos.y,
                  originalLayer: { ...layer },
                  layerCenterX,
                  layerCenterY,
                  startAngle,
                });
                return;
              }
            }
            if (
                worldPos.x < layer.x || worldPos.x > layer.x + layer.width ||
                worldPos.y < layer.y || worldPos.y > layer.y + layer.height
            ) {
               setSelectedForResizeId(null);
            }
        }
      }

      let hitLayerIndex = -1;
      for (let i = layers.length - 1; i >= 0; i--) {
        const layer = layers[i];
        if (!layer.locked && layer.visible) {
            const centerX = layer.x + layer.width / 2;
            const centerY = layer.y + layer.height / 2;
            const translatedX = worldPos.x - centerX;
            const translatedY = worldPos.y - centerY;
            const cosR = Math.cos(-layer.rotation);
            const sinR = Math.sin(-layer.rotation);
            const rotatedX = translatedX * cosR - translatedY * sinR;
            const rotatedY = translatedX * sinR + translatedY * cosR;

            if (
                rotatedX >= -layer.width / 2 && rotatedX <= layer.width / 2 &&
                rotatedY >= -layer.height / 2 && rotatedY <= layer.height / 2
            ) {
                hitLayerIndex = i;
                break;
            }
        }
      }

      if (hitLayerIndex !== -1) {
        const hitLayer = layers[hitLayerIndex];
        // handleSelectLayer is now responsible for setting active/multi-selected layers
        
        setMovingLayerInfo({
          id: hitLayer.id,
          offsetX: worldPos.x - hitLayer.x,
          offsetY: worldPos.y - hitLayer.y,
        });
      } else {
        setIsPanning(true);
        setLastMousePosition({ x: event.clientX, y: event.clientY });
        setMultiSelectedLayerIds(new Set());
        setActiveLayerId(null);
      }
    } else if (activeTool === 'select' && layers.length > 0) {
      setIsSelecting(true);
      setSelectionRect(null);
      const dpr = window.devicePixelRatio || 1;
      setSelectionRect({ startX: screenX * dpr, startY: screenY * dpr, endX: screenX * dpr, endY: screenY * dpr });
    }
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTool === 'brush' && isDrawing && tempDrawingCanvasRef.current) {
        const { x, y } = getCanvasCoordinates(event);
        const ctx = tempDrawingCanvasRef.current.getContext('2d');
        if(ctx) {
            ctx.lineTo(x * (window.devicePixelRatio || 1), y * (window.devicePixelRatio || 1));
            ctx.stroke();

            // Draw temp canvas onto main canvas for live preview
            const mainCtx = canvasRef.current?.getContext('2d');
            if (mainCtx) {
                draw(); // Redraw base layers
                mainCtx.drawImage(tempDrawingCanvasRef.current, 0, 0);
            }
        }
        return;
    }
    
    if (resizingInfo) {
      const { id, handle, originalLayer } = resizingInfo;
      const { x: screenX, y: screenY } = getCanvasCoordinates(event);
      const worldPos = screenToWorld(screenX, screenY);

      if (event.shiftKey) { // Rotation Logic
        const { layerCenterX, layerCenterY, startAngle } = resizingInfo;
        const currentAngle = Math.atan2(worldPos.y - layerCenterY, worldPos.x - layerCenterX);
        const deltaAngle = currentAngle - startAngle;
        const newRotation = originalLayer.rotation + deltaAngle;
        setLayers(prev => prev.map(l => l.id === id ? { ...l, rotation: newRotation } : l));
        return;
      }

      // Resize Logic
      const minSize = 10;
      let { x, y, width, height } = originalLayer;

      const dx = worldPos.x - resizingInfo.startMouseX;
      const dy = worldPos.y - resizingInfo.startMouseY;
      
      const applyResize = (newVals: Partial<Layer>) => {
        setLayers(prev => prev.map(l => l.id === id ? {...l, ...newVals} : l));
      };

      if (originalLayer.type === 'text') {
        const originalFontSize = originalLayer.fontSize;
        let scaleFactor = 1;
        if (handle.includes('Right')) scaleFactor = (originalLayer.width + dx) / originalLayer.width;
        else if (handle.includes('Left')) scaleFactor = (originalLayer.width - dx) / originalLayer.width;
        else if (handle.includes('Bottom')) scaleFactor = (originalLayer.height + dy) / originalLayer.height;
        else if (handle.includes('Top')) scaleFactor = (originalLayer.height - dy) / originalLayer.height;

        const newFontSize = Math.max(8, originalFontSize * scaleFactor);
        
        let newX = x;
        let newY = y;
        if(handle.includes('Left')) newX = originalLayer.x + dx;
        if(handle.includes('Top')) newY = originalLayer.y + dy;

        applyResize({ fontSize: newFontSize, x: newX, y: newY });

      } else if (originalLayer.type === 'image') {
        if (event.ctrlKey || event.metaKey) {
            // Proportional scaling
            const aspectRatio = originalLayer.width / originalLayer.height;
            let newWidth = width;
            let newHeight = height;

            const proposedWidthFromDx = handle.includes('Left') ? originalLayer.width - dx : originalLayer.width + dx;
            const proposedHeightFromDy = handle.includes('Top') ? originalLayer.height - dy : originalLayer.height + dy;

            if (handle.includes('Left') || handle.includes('Right')) {
                if (handle.includes('Top') || handle.includes('Bottom')) { // Corner
                    if (Math.abs(dx) / originalLayer.width > Math.abs(dy) / originalLayer.height) {
                        newWidth = proposedWidthFromDx;
                        newHeight = newWidth / aspectRatio;
                    } else {
                        newHeight = proposedHeightFromDy;
                        newWidth = newHeight * aspectRatio;
                    }
                } else {
                    newWidth = proposedWidthFromDx;
                    newHeight = newWidth / aspectRatio;
                }
            } else {
                newHeight = proposedHeightFromDy;
                newWidth = newHeight * aspectRatio;
            }

            if (newWidth >= minSize && newHeight >= minSize) {
                width = newWidth;
                height = newHeight;
                if (handle.includes('Left')) x = originalLayer.x + originalLayer.width - newWidth;
                if (handle.includes('Top')) y = originalLayer.y + originalLayer.height - newHeight;
                if (handle === 'top' || handle === 'bottom') x = originalLayer.x + (originalLayer.width - newWidth) / 2;
                if (handle === 'left' || handle === 'right') y = originalLayer.y + (originalLayer.height - newHeight) / 2;
            }
        } else {
            // Non-proportional scaling
            if (handle.includes('Right')) width = Math.max(minSize, originalLayer.width + dx);
            if (handle.includes('Bottom')) height = Math.max(minSize, originalLayer.height + dy);
            if (handle.includes('Left')) {
              const newWidth = originalLayer.width - dx;
              if (newWidth > minSize) { width = newWidth; x = originalLayer.x + dx; }
            }
            if (handle.includes('Top')) {
              const newHeight = originalLayer.height - dy;
              if (newHeight > minSize) { height = newHeight; y = originalLayer.y + dy; }
            }
        }
        applyResize({ x, y, width, height });
      }
      return;
    }

    if (movingLayerInfo) {
      const { x: screenX, y: screenY } = getCanvasCoordinates(event);
      const worldPos = screenToWorld(screenX, screenY);
      const newX = worldPos.x - movingLayerInfo.offsetX;
      const newY = worldPos.y - movingLayerInfo.offsetY;
      
      const dx = newX - layers.find(l => l.id === movingLayerInfo.id)!.x;
      const dy = newY - layers.find(l => l.id === movingLayerInfo.id)!.y;

      setLayers(prevLayers =>
        prevLayers.map(layer => {
          if (layer.id === movingLayerInfo.id || multiSelectedLayerIds.has(layer.id)) {
            return { ...layer, x: layer.x + dx, y: layer.y + dy };
          }
          return layer;
        })
      );
      return;
    }
    
    if (activeTool === 'pan' && isPanning) {
      const dx = event.clientX - lastMousePosition.x;
      const dy = event.clientY - lastMousePosition.y;
      setTransform(prev => ({ ...prev, offsetX: prev.offsetX + dx, offsetY: prev.offsetY + dy }));
      setLastMousePosition({ x: event.clientX, y: event.clientY });
    } else if (activeTool === 'select' && isSelecting) {
      const { x, y } = getCanvasCoordinates(event);
      const dpr = window.devicePixelRatio || 1;
      setSelectionRect(prev => prev ? { ...prev, endX: x * dpr, endY: y * dpr } : null);
    }
  };
  
  const handleMouseUpOrLeave = () => {
    if (activeTool === 'brush' && isDrawing && tempDrawingCanvasRef.current) {
        setIsDrawing(false);
        const img = new Image();
        img.onload = () => {
            const worldPos = screenToWorld(0, 0);
            setLayersWithHistory(prev => {
                const newLayer: ImageLayer = {
                    id: `layer-${Date.now()}`,
                    name: getNewLayerName(prev, '筆刷'),
                    type: 'image',
                    image: img,
                    x: worldPos.x,
                    y: worldPos.y,
                    width: img.width / transform.scale / (window.devicePixelRatio || 1),
                    height: img.height / transform.scale / (window.devicePixelRatio || 1),
                    rotation: 0,
                    visible: true,
                    locked: false,
                };
                setActiveLayerId(newLayer.id);
                return [...prev, newLayer]
            });
        };
        img.src = tempDrawingCanvasRef.current.toDataURL();
        tempDrawingCanvasRef.current.getContext('2d')?.clearRect(0,0, tempDrawingCanvasRef.current.width, tempDrawingCanvasRef.current.height);
        draw(); // Redraw canvas without temp drawing
    }
    
    if (resizingInfo) {
        setLayersWithHistory(layers => [...layers]);
        setResizingInfo(null);
    }
    if (movingLayerInfo) {
      setLayersWithHistory(layers => [...layers]);
    }
    setIsPanning(false);
    setMovingLayerInfo(null);
    
    if (activeTool === 'select') {
        setIsSelecting(false);
        if (selectionRect && (selectionRect.startX !== selectionRect.endX || selectionRect.startY !== selectionRect.endY)) {
            setShowConfirmModal(true);
        } else {
            setSelectionRect(null);
        }
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    if (!canvasRef.current || editingTextInfo) return;
    const scaleAmount = 1.1;
    const { x: mouseX, y: mouseY } = getCanvasCoordinates(event);
    
    const newScale = event.deltaY > 0 ? transform.scale / scaleAmount : transform.scale * scaleAmount;
    const newOffsetX = mouseX - (mouseX - transform.offsetX) * (newScale / transform.scale);
    const newOffsetY = mouseY - (mouseY - transform.offsetY) * (newScale / transform.scale);

    setTransform({ scale: newScale, offsetX: newOffsetX, offsetY: newOffsetY });
  };

  const handleConfirmCrop = () => {
    if (!activeLayerId) {
        alert('請先從圖層面板中選擇一個圖層進行裁切。');
        setShowConfirmModal(false);
        setSelectionRect(null);
        return;
    }
    
    const activeLayer = layers.find(l => l.id === activeLayerId);
    if (!activeLayer || activeLayer.type !== 'image' || activeLayer.locked || !selectionRect) {
        setShowConfirmModal(false);
        setSelectionRect(null);
        return;
    }

    const dpr = window.devicePixelRatio || 1;
    const normRect = {
        x: Math.min(selectionRect.startX, selectionRect.endX) / dpr,
        y: Math.min(selectionRect.startY, selectionRect.endY) / dpr,
        width: Math.abs(selectionRect.startX - selectionRect.endX) / dpr,
        height: Math.abs(selectionRect.startY - selectionRect.endY) / dpr,
    };
    const worldSelectionStart = screenToWorld(normRect.x, normRect.y);
    const worldSelectionEnd = screenToWorld(normRect.x + normRect.width, normRect.y + normRect.height);
    const worldSelection = { x: worldSelectionStart.x, y: worldSelectionStart.y, width: worldSelectionEnd.x - worldSelectionStart.x, height: worldSelectionEnd.y - worldSelectionStart.y };
    
    const intersection = {
        x: Math.max(activeLayer.x, worldSelection.x), y: Math.max(activeLayer.y, worldSelection.y), width: 0, height: 0,
    };
    intersection.width = Math.min(activeLayer.x + activeLayer.width, worldSelection.x + worldSelection.width) - intersection.x;
    intersection.height = Math.min(activeLayer.y + activeLayer.height, worldSelection.y + worldSelection.height) - intersection.y;
    if (intersection.width <= 0 || intersection.height <= 0) {
        setShowConfirmModal(false);
        setSelectionRect(null);
        return;
    }

    const sourceX = intersection.x - activeLayer.x, sourceY = intersection.y - activeLayer.y;
    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = intersection.width;
    cropCanvas.height = intersection.height;
    cropCanvas.getContext('2d')?.drawImage(activeLayer.image, sourceX, sourceY, intersection.width, intersection.height, 0, 0, intersection.width, intersection.height);
    
    const croppedImage = new Image();
    croppedImage.onload = () => {
      setLayersWithHistory(prev => {
        const newLayer: ImageLayer = {
            id: `layer-${Date.now()}`,
            name: getNewLayerName(prev, '裁切'),
            type: 'image', image: croppedImage, x: intersection.x, y: intersection.y,
            width: croppedImage.width, height: croppedImage.height, rotation: 0, visible: true, locked: false,
        };
        setActiveLayerId(newLayer.id);
        return [...prev, newLayer];
      });
    };
    croppedImage.src = cropCanvas.toDataURL();
    setShowConfirmModal(false);
    setSelectionRect(null);
    setActiveTool('pan');
  };

  const handleCancelCrop = () => {
      setShowConfirmModal(false);
      setSelectionRect(null);
  }

  const handleDeleteLayer = (layerId: string) => {
    const layerToDelete = layers.find(l => l.id === layerId);
    if (!layerToDelete || layerToDelete.locked) return;
    
    const layerIndex = layers.findIndex(l => l.id === layerId);
    if (layerIndex === 0) return; // Cannot delete base layer

    if(selectedForResizeId === layerId) setSelectedForResizeId(null);
    if(editingTextInfo?.id === layerId) setEditingTextInfo(null);
    
    const newLayers = layers.filter(l => l.id !== layerId);
    if (activeLayerId === layerId) {
      setActiveLayerId(newLayers.length > 0 ? newLayers[newLayers.length - 1].id : null);
    }
    setMultiSelectedLayerIds(prev => { const newSet = new Set(prev); newSet.delete(layerId); return newSet; });
    setLayersWithHistory(newLayers);
  };
  
  const handleSelectLayer = (id: string, e: React.MouseEvent) => {
      const isMultiSelect = e.ctrlKey || e.metaKey;
      setActiveLayerId(id);
      setSelectedForResizeId(null);
      setEditingTextInfo(null);
      
      setMultiSelectedLayerIds(prev => {
          const newSet = isMultiSelect ? new Set(prev) : new Set<string>();
          if (isMultiSelect && newSet.has(id)) {
              newSet.delete(id);
          } else {
              newSet.add(id);
          }
          if(newSet.size === 0 && activeLayerId) newSet.add(activeLayerId);
          return newSet;
      });
  }
  
  const handleToggleVisibility = (layerId: string) => {
    setLayersWithHistory(prev => prev.map(l => (l.id === layerId ? { ...l, visible: !l.visible } : l)));
  };

  const handleToggleLock = (layerId: string) => {
    const isLocking = !layers.find(l => l.id === layerId)?.locked;
    if (isLocking && selectedForResizeId === layerId) setSelectedForResizeId(null);
    setLayersWithHistory(prev => prev.map(l => (l.id === layerId ? { ...l, locked: !l.locked } : l)));
  };

  const handleReorderLayers = (dragIndex: number, dropIndex: number) => {
    setLayersWithHistory(prevLayers => {
        if (dragIndex === dropIndex) return prevLayers;
        const newLayers = [...prevLayers];
        const [draggedLayer] = newLayers.splice(dragIndex, 1);
        newLayers.splice(dropIndex, 0, draggedLayer);
        return newLayers;
    });
  };
  
  const handleTextLayerChange = (id: string, prop: keyof TextLayer, value: any) => {
      // Using setLayersWithHistory for sliders will create many history entries,
      // but it fixes the bug of property changes not being undoable at all.
      // A more advanced solution would involve debouncing or onMouseUp handlers.
      setLayersWithHistory(prev => prev.map(l => (l.id === id ? { ...l, [prop]: value } : l)));
  };
  
  const handleTextEditCommit = () => {
    if (editingTextInfo) {
        setLayersWithHistory(prev => prev.map(l => (l.id === editingTextInfo.id ? { ...l, text: editingTextInfo.text } : l)));
        setEditingTextInfo(null);
    }
  };

  const handleRenameLayer = (id: string, newName: string) => {
    setLayersWithHistory(prev => prev.map(l => (l.id === id ? { ...l, name: newName } : l)));
  };

  const handleOpenSaveModal = () => {
    const visibleLayers = layers.filter(l => l.visible);
    if (visibleLayers.length === 0) return;

    const bounds = visibleLayers.reduce((acc, layer) => ({
        minX: Math.min(acc.minX, layer.x),
        minY: Math.min(acc.minY, layer.y),
        maxX: Math.max(acc.maxX, layer.x + layer.width),
        maxY: Math.max(acc.maxY, layer.y + layer.height),
    }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    
    const width = Math.round(bounds.maxX - bounds.minX);
    const height = Math.round(bounds.maxY - bounds.minY);

    if (width > 0 && height > 0) {
        setSaveDimensions({ width, height });
    }
    setShowSaveModal(true);
  };

  const triggerDownload = (href: string, filename: string) => {
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if(href.startsWith('blob:')) {
          URL.revokeObjectURL(href);
      }
  }

  const handleDownload = async (options: { width: number; height: number; format: SaveFormat; quality: number; }) => {
    const { width, height, format, quality } = options;
    const visibleLayers = layers.filter(l => l.visible);
    if (visibleLayers.length === 0) return;

    const bounds = visibleLayers.reduce((acc, layer) => ({
        minX: Math.min(acc.minX, layer.x), minY: Math.min(acc.minY, layer.y),
        maxX: Math.max(acc.maxX, layer.x + layer.width), maxY: Math.max(acc.maxY, layer.y + layer.height),
    }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

    const sourceWidth = bounds.maxX - bounds.minX;
    const sourceHeight = bounds.maxY - bounds.minY;
    if(sourceWidth <= 0 || sourceHeight <= 0) return;

    const scale = Math.min(width / sourceWidth, height / sourceHeight);
    const offsetX = (width - sourceWidth * scale) / 2;
    const offsetY = (height - sourceHeight * scale) / 2;
    
    const filename = `export.${format}`;

    if (format === 'svg') {
        const svgElements = visibleLayers.map(layer => {
            const elX = (layer.x - bounds.minX) * scale + offsetX;
            const elY = (layer.y - bounds.minY) * scale + offsetY;
            const elW = layer.width * scale;
            const elH = layer.height * scale;
            const transform = layer.rotation ? `rotate(${layer.rotation * 180 / Math.PI} ${elX + elW / 2} ${elY + elH / 2})` : '';
            if (layer.type === 'image') {
                return `<image href="${layer.image.src}" x="${elX}" y="${elY}" width="${elW}" height="${elH}" transform="${transform}" />`;
            }
            if (layer.type === 'text') {
                // Simplified SVG text export. Does not handle multi-line perfectly.
                return `<text x="${elX}" y="${elY + layer.fontSize * scale}" font-family="${layer.fontFamily}" font-size="${layer.fontSize * scale}" fill="${layer.color}" letter-spacing="${layer.letterSpacing * scale}" transform="${transform}">${layer.text.split('\n')[0]}</text>`;
            }
            return '';
        }).join('');
        const svgString = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${svgElements}</svg>`;
        const blob = new Blob([svgString], { type: 'image/svg+xml' });
        triggerDownload(URL.createObjectURL(blob), filename);
        setShowSaveModal(false);
        return;
    }
    
    // For PNG, JPG, PDF - use canvas
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = width;
    exportCanvas.height = height;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    ctx.translate(-bounds.minX, -bounds.minY);

    visibleLayers.forEach(layer => {
        ctx.save();
        // Move to the center of the layer
        ctx.translate(layer.x + layer.width / 2, layer.y + layer.height / 2);
        // Rotate
        ctx.rotate(layer.rotation);

        if(layer.type === 'image') {
            ctx.drawImage(layer.image, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
        } else if (layer.type === 'text') {
            ctx.fillStyle = layer.color;
            ctx.font = `${layer.fontSize}px ${layer.fontFamily}`;
            ctx.textBaseline = 'top';
            const lines = layer.text.split('\n');
            lines.forEach((line, lineIndex) => {
                let currentX = -layer.width / 2;
                const yPos = -layer.height / 2 + lineIndex * layer.fontSize * 1.2;
                for (let i = 0; i < line.length; i++) {
                    const char = line[i];
                    ctx.fillText(char, currentX, yPos);
                    currentX += ctx.measureText(char).width + layer.letterSpacing;
                }
            });
        }
        ctx.restore();
    });
    ctx.restore();
    
    if (format === 'pdf') {
        const { jsPDF } = jspdf;
        const imgData = exportCanvas.toDataURL('image/png');
        const doc = new jsPDF({
            orientation: width > height ? 'l' : 'p',
            unit: 'px',
            format: [width, height]
        });
        doc.addImage(imgData, 'PNG', 0, 0, width, height);
        doc.save(filename);
    } else {
        const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
        const dataUrl = exportCanvas.toDataURL(mimeType, quality);
        triggerDownload(dataUrl, filename);
    }

    setShowSaveModal(false);
  };

  const getCursor = () => {
    if (resizingInfo) {
      const { handle } = resizingInfo;
      if (handle === 'top' || handle === 'bottom') return 'ns-resize';
      if (handle === 'left' || handle === 'right') return 'ew-resize';
      if (handle === 'topLeft' || handle === 'bottomRight') return 'nwse-resize';
      if (handle === 'topRight' || handle === 'bottomLeft') return 'nesw-resize';
    }
    switch (activeTool) {
        case 'pan': return isPanning || movingLayerInfo ? 'grabbing' : 'grab';
        case 'select': return 'crosshair';
        case 'brush': return 'crosshair';
        case 'text': return 'text';
        default: return 'default';
    }
  };
  
  const activeLayer = layers.find(l => l.id === activeLayerId);

  return (
    <div className="app-container">
       {showConfirmModal && <ConfirmModal onConfirm={handleConfirmCrop} onCancel={handleCancelCrop} />}
       {showSaveModal && <SaveModal onConfirm={handleDownload} onCancel={() => setShowSaveModal(false)} initialWidth={saveDimensions.width} initialHeight={saveDimensions.height} />}
       <div className="main-content-wrapper">
            <div className="sidebar">
                <input id="file-input" type="file" accept="image/*" ref={fileInputRef} onChange={handleImageUpload} style={{ display: 'none' }} />
                <button className="tool-button" title="上傳圖片" onClick={handleUploadClick}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 8.25H7.5a2.25 2.25 0 0 0-2.25 2.25v9a2.25 2.25 0 0 0 2.25 2.25h9A2.25 2.25 0 0 0 18.75 19.5v-9a2.25 2.25 0 0 0-2.25-2.25H15M12 15V3m0 0-3.75 3.75M12 3l3.75 3.75" /></svg></button>
                <button className={`tool-button ${activeTool === 'pan' ? 'active' : ''}`} title="拖曳" onClick={() => setActiveTool('pan')}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.042 21.672 13.684 16.6m0 0-2.51 2.225.569-9.47 5.227 7.917-3.286-.672ZM12 2.25V4.5m5.834.166-1.591 1.591M20.25 12h-2.25M13.5 20.25a4.5 4.5 0 0 1-4.5-4.5V4.5A4.5 4.5 0 0 1 13.5 9H18a4.5 4.5 0 0 1 4.5 4.5v.75a4.5 4.5 0 0 1-4.5 4.5H13.5Z" /></svg></button>
                <button className={`tool-button ${activeTool === 'select' ? 'active' : ''}`} title="選取 (X)" onClick={() => setActiveTool('select')} disabled={layers.length === 0}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 3.75H6A2.25 2.25 0 0 0 3.75 6v1.5M16.5 3.75H18A2.25 2.25 0 0 1 20.25 6v1.5m0 9V18A2.25 2.25 0 0 1 18 20.25h-1.5m-9 0H6A2.25 2.25 0 0 1 3.75 18v-1.5" /></svg></button>
                <button className={`tool-button ${activeTool === 'brush' ? 'active' : ''}`} title="畫筆" onClick={() => setActiveTool('brush')} disabled={layers.length === 0}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" /></svg></button>
                <button className={`tool-button ${activeTool === 'text' ? 'active' : ''}`} title="文字" onClick={() => setActiveTool('text')} disabled={layers.length === 0}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m-6.75-15h13.5" /></svg></button>
            </div>
            <div className="canvas-container">
                {editingTextInfo && (
                    <textarea
                        ref={textInputRef}
                        className="text-editor"
                        value={editingTextInfo.text}
                        onChange={(e) => setEditingTextInfo(info => info ? { ...info, text: e.target.value } : null)}
                        onBlur={handleTextEditCommit}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleTextEditCommit(); }}}
                        style={{
                            left: `${editingTextInfo.x}px`,
                            top: `${editingTextInfo.y}px`,
                            fontSize: `${editingTextInfo.fontSize * editingTextInfo.scale}px`,
                            lineHeight: 1.2,
                            color: editingTextInfo.color,
                            letterSpacing: `${editingTextInfo.letterSpacing * editingTextInfo.scale}px`,
                            transformOrigin: 'top left',
                            transform: `scale(${editingTextInfo.scale})`,
                        }}
                        autoFocus
                    />
                )}
                <div className="right-panels">
                    {showLayerPanel && <LayerPanel layers={layers} onDeleteLayer={handleDeleteLayer} activeLayerId={activeLayerId} multiSelectedLayerIds={multiSelectedLayerIds} onSelectLayer={handleSelectLayer} onToggleVisibility={handleToggleVisibility} onToggleLock={handleToggleLock} onReorderLayers={handleReorderLayers} onRenameLayer={handleRenameLayer} />}
                    <PropertiesPanel 
                        activeTool={activeTool} 
                        brushOptions={brushOptions} 
                        onBrushOptionsChange={(prop, value) => setBrushOptions(prev => ({ ...prev, [prop]: value }))} 
                        activeLayer={activeLayer} 
                        onTextLayerChange={handleTextLayerChange}
                    />
                </div>
                <canvas
                id="main-canvas"
                ref={canvasRef}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUpOrLeave}
                onMouseLeave={handleMouseUpOrLeave}
                onWheel={handleWheel}
                onDoubleClick={handleDoubleClick}
                style={{ cursor: getCursor() }}
                />
            </div>
       </div>
       <div className="bottom-toolbar">
            <button className="tool-button" title="儲存並下載" onClick={handleOpenSaveModal} disabled={layers.length === 0}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg></button>
            <button className="tool-button" title="圖層" onClick={() => setShowLayerPanel(prev => !prev)}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6" /></svg></button>
            <button className="tool-button" title="復原" onClick={handleUndo} disabled={historyIndex === 0}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" /></svg></button>
            <button className="tool-button" title="重做" onClick={handleRedo} disabled={historyIndex >= history.current.length - 1}><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m15 15 6-6m0 0-6-6m6 6H9a6 6 0 0 0 0 12h3" /></svg></button>
        </div>
    </div>
  );
};

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}