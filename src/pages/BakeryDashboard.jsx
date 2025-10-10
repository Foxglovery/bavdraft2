import React, { useState, useEffect, useMemo } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  Box,
  Grid,
  Card,
  CardContent,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  AppBar,
  Toolbar,
  Typography,
  TextField,
  Button,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Chip,
  List,
  ListItem,
  ListItemText,
  Divider,
  Alert,
  CircularProgress,
  Tabs,
  Tab
} from '@mui/material';
import {
  addInventory,
  getMyLabelQueue,
  markQueuePrinted,
  addProductionLog,
  getProductionLogsByDate,
  getRecentProductionLogs,
  getProducts,
  getOilBatches,
  addBatch,
  getPendingRetailRequests,
  updateRetailRequest,
  getInventory,
  updateInventory,
  generateBatchCode,
  onAuthChange,
  getProductionLogsFiltered,
  upsertQueueItem
} from '../services/firebase';

// functions for labeling and queueing print jobs
function labelPayload(item) {
  // Keep it tiny but scannable; include queue doc id so fulfillment can decrement by id
  return JSON.stringify({ t: 'queue', id: item.id, p: item.productAcronym, b: item.batchCode });
}

function LabelCell({ item }) {
  return (
    <Box className="label-cell" sx={{ p: 1, border: '1px dashed #ddd' }}>
      <Box display="flex" justifyContent="center">
        <QRCodeCanvas value={labelPayload(item)} size={128} />
      </Box>
      <Box sx={{ mt: 1, textAlign: 'center' }}>
        <Typography variant="subtitle2">
          {item.productAcronym} — {item.batchCode}
        </Typography>
        <Typography variant="caption" display="block">
          Total: {item.qtyTotal ?? 0} • Remaining: {item.qtyRemaining ?? 0}
        </Typography>
        <Typography variant="caption" color="text.secondary" display="block">
          {item.dosageMg}mg • {item.oilType} • {item.dateStr}
        </Typography>
      </Box>
    </Box>
  );
}

function LabelSheet({ items, perSheet }) {
  // 6-up = 2x3, 12-up = 3x4
  const perRow = perSheet === 6 ? 2 : 3;
  const pages = [];
  for (let i = 0; i < items.length; i += perSheet) pages.push(items.slice(i, i + perSheet));
  return (
    <Box className="print-sheet-wrap">
      {pages.map((pageItems, pageIndex) => (
        <Box key={pageIndex} className="print-page">
          <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${perRow}, 1fr)`, gap: 2, p: 2 }}>
            {pageItems.map((it) => <LabelCell key={it.id} item={it} />)}
          </Box>
          <div className="page-break" />
        </Box>
      ))}
    </Box>
  );
}


function BakeryDashboard() {
  const [products, setProducts] = useState([]);
  const [oilBatches, setOilBatches] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(0);
  const [todayLogs, setTodayLogs] = useState([]);
  const todayStr = new Date().toISOString().split('T')[0]; // 'YYYY-MM-DD'

  // Batch creation form state
  const [selectedProduct, setSelectedProduct] = useState('');
  const [selectedOilBatches, setSelectedOilBatches] = useState([]);
  const [quantity, setQuantity] = useState('');
  const [dosageMg, setDosageMg] = useState('');
  const [batchCode, setBatchCode] = useState('');
  // Production log state
const [filterAcronym, setFilterAcronym] = useState('');
const [filterUser, setFilterUser] = useState('');
const [startDate, setStartDate] = useState(''); // blank = no lower bound
const [endDate, setEndDate] = useState('');     // blank = no upper bound

// QR Code labels and scanning
const [labelQueue, setLabelQueue] = useState([]);
const [askQtyFor, setAskQtyFor] = useState(null); // the log row we’re adding
const [printOpen, setPrintOpen] = useState(false);
const [perSheet, setPerSheet] = useState(12); // 6 or 12
const [labelQty, setLabelQty] = useState('');
const [labelSaving, setLabelSaving] = useState(false);

const loadMyQueue = async () => {
  if (!currentUser?.uid) return;
  try {
    const rows = await getMyLabelQueue(currentUser.uid);
    setLabelQueue(rows);
  } catch (e) {
    console.error('[LabelQueue] loadMyQueue failed', e);
  }
};


  useEffect(() => {
    loadData();
    const unsub = onAuthChange(async (u) => {
      setCurrentUser(u);
      if (u?.uid) {
        await loadMyQueue();   // keep the queue in sync as soon as we know the user
      } else {
        setLabelQueue([]);
      }
    });
    return () => unsub();
  }, []);
  // keep an eye on this, may need to delete
  useEffect(() => {
  if (currentUser?.uid) loadMyQueue();
}, [currentUser?.uid]);

  useEffect(() => {
  const t = setTimeout(() => {
    loadFilteredLogs({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      productAcronym: filterAcronym || undefined,
      userEmail: filterUser || undefined,
    });
  }, 250); // debounce typing
  return () => clearTimeout(t);
}, [startDate, endDate, filterAcronym, filterUser]);


  

  const loadData = async () => {
    try {
      const [productsData, oilBatchesData, requestsData, inventoryData] = await Promise.all([
        getProducts(),
        getOilBatches(),
        getPendingRetailRequests(),
        getInventory()
      ]);
      
      setProducts(productsData);
      setOilBatches(oilBatchesData);
      setPendingRequests(requestsData);
      setInventory(inventoryData);
      await loadFilteredLogs();
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };
 const loadFilteredLogs = async (overrides = {}) => {
  try {
    const logs = await getProductionLogsFiltered({
      startDate: startDate || undefined, // blank means: don't filter by date
      endDate: endDate || undefined,
      productAcronym: filterAcronym || undefined,
      userEmail: filterUser || undefined,
      ...overrides
    });
    setTodayLogs(logs);
  } catch (e) {
    console.error('Failed to load filtered logs', e);
  }
};



    const loadTodayProductionLogs = async () => {
    try {
      const logs = await getProductionLogsByDate(todayStr);
      setTodayLogs(logs);
    } catch (e) {
      console.error('Failed to load production logs', e);
    }
  };


  const recomputeBatchCode = (
    nextProductId = selectedProduct,
    nextDosage = dosageMg,
    nextOilBatchId = selectedOilBatches[0]?.oilBatchId
  ) => {
    const product = products.find(p => p.id === nextProductId);
    const batch = oilBatches.find(b => b.id === nextOilBatchId);
    if (!product) {
      setBatchCode('');
      return;
    }
    const oilType = batch?.type || '';
    const numeric = String(batch?.oilBatchCode || '')
      .replace(/^DC/i, '')
      .replace(/[^0-9]/g, '') || '0000';
    const prefix = `${nextDosage || ''}${oilType}${product.acronym}`;
    setBatchCode(generateBatchCode(prefix, numeric));
  };

  const handleProductChange = (event) => {
    const productId = event.target.value;
    setSelectedProduct(productId);
    recomputeBatchCode(productId, undefined, undefined);
  };

  const handleOilBatchAdd = () => {
    const newOilBatch = { oilBatchId: '', type: '' };
    setSelectedOilBatches([...selectedOilBatches, newOilBatch]);
  };

  const handleOilBatchChange = (index, field, value) => {
    const updatedOilBatches = [...selectedOilBatches];
    updatedOilBatches[index][field] = value;
    setSelectedOilBatches(updatedOilBatches);

    if (field === 'oilBatchId') {
      recomputeBatchCode(undefined, undefined, value);
    }
  };

  const handleOilBatchRemove = (index) => {
    const updatedOilBatches = selectedOilBatches.filter((_, i) => i !== index);
    setSelectedOilBatches(updatedOilBatches);
  };

  const handleCreateBatch = async () => {
    try {
      const product = products.find(p => p.id === selectedProduct);
      if (!product) return;

      const selectedOil = oilBatches.find(b => b.id === selectedOilBatches[0]?.oilBatchId);
      const batchData = {
        batchCode: batchCode,
        productId: `/products/${product.id}`,
        productAcronym: product.acronym,
        oilBatchId: selectedOil ? `/oilBatches/${selectedOil.id}` : '',
        oilBatchCode: selectedOil?.oilBatchCode || '',
        oilType: selectedOil?.type || '',
        dosageMg: Number(dosageMg || 0),
        quantityProduced: parseInt(quantity),
        remainingQuantity: parseInt(quantity), // Initialize remaining quantity same as produced
        dateMade: new Date(),
        dateStr: todayStr, // keep this consistent too, if you use it elsewhere
      };

      let batchId = '';
      try {
        const batchRef = await addBatch(batchData); // if your addBatch returns a docRef
        if (batchRef?.id) batchId = batchRef.id;
      } catch (e) {
        console.warn('addBatch did not return a docRef (continuing):', e);
      }

      // Update inventory - ensure we use the product acronym, not the document ID
      const productAcronym = product.acronym || product.id;
      console.log('Using product acronym for inventory:', productAcronym);
      
      const existingInventory = inventory.find(inv => inv.productId === productAcronym);
      console.log('Found existing inventory for', productAcronym, ':', existingInventory);
      
      if (existingInventory) {
        const newTotal = existingInventory.totalAvailable + parseInt(quantity);
        console.log(`Updating inventory: ${existingInventory.totalAvailable} + ${quantity} = ${newTotal}`);
        await updateInventory(existingInventory.id, {
          totalAvailable: newTotal
        });
      } else {
        console.log('Creating new inventory for', productAcronym, 'with quantity:', quantity);
        await addInventory({
          productId: productAcronym,
          totalAvailable: parseInt(quantity)
        });
      }
      // Write production log entry
await addProductionLog({
date: todayStr, // 'YYYY-MM-DD' for easy date filtering (matches fulfillment logs style)
batchId,
batchCode: batchData.batchCode,
productId: batchData.productId,        // stored as '/products/<id>'
productAcronym: batchData.productAcronym,
oilBatchId: batchData.oilBatchId,      // '/oilBatches/<id>' or ''
oilBatchCode: batchData.oilBatchCode,
oilType: batchData.oilType,
dosageMg: batchData.dosageMg,
quantityProduced: batchData.quantityProduced,
userId: currentUser?.uid || 'unknown',
userEmail: currentUser?.email || '',
});


      // Reset form
      setSelectedProduct('');
      setSelectedOilBatches([]);
      setQuantity('');
      setBatchCode('');
      
      // Reload data
      await loadData();
      await loadTodayProductionLogs();
    } catch (error) {
      console.error('Error creating batch:', error);
    }
  };

  const groupedLogsByDate = useMemo(() => {
  const acc = {};
  for (const row of todayLogs) {
    const d = row.date || '—';
    (acc[d] ||= []).push(row);
  }
  // Sort entries within each day by createdAt desc (fallback to 0)
  Object.values(acc).forEach(list =>
    list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
  );
  // Sort day keys newest first
  const dates = Object.keys(acc).sort((a, b) => b.localeCompare(a));
  return { acc, dates };
}, [todayLogs]);

  const handleMarkFulfilled = async (requestId) => {
    try {
      await updateRetailRequest(requestId, { status: 'fulfilled' });
      loadData();
    } catch (error) {
      console.error('Error marking request as fulfilled:', error);
    }
  };


  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    
    <Box>
      <style>{`
    @media print {
      .MuiAppBar-root, .MuiToolbar-root { display: none !important; }
      .page-break { page-break-after: always; }
      @page { size: letter; margin: 0.5in; }
      .label-cell { border: none !important; }
    }
  `}</style>
      <Typography variant="h4" component="h1" gutterBottom>
        Bakery Dashboard
      </Typography>

      <Tabs value={activeTab} onChange={(e, newValue) => setActiveTab(newValue)} sx={{ mb: 3 }}>
        <Tab label="Create Batch" />
        <Tab label="Retail Requests" />
        <Tab label="Production Log" />
      </Tabs>

      {activeTab === 0 && (
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              Create New Batch
            </Typography>
            
            <Grid container spacing={3}>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Product</InputLabel>
                  <Select
                    value={selectedProduct}
                    onChange={handleProductChange}
                    label="Product"
                  >
                    {products.map((product) => (
                      <MenuItem key={product.id} value={product.id}>
                        {product.name} ({product.acronym})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Quantity"
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </Grid>

              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Dosage (mg)"
                  type="number"
                  value={dosageMg}
                  onChange={(e) => {
                    setDosageMg(e.target.value);
                    recomputeBatchCode(undefined, e.target.value, undefined);
                  }}
                  helperText="Required; appears at start of batch code"
                />
              </Grid>

              <Grid item xs={12}>
                <Typography variant="subtitle1" gutterBottom>
                  Oil Batches
                </Typography>
                {selectedOilBatches.map((oilBatch, index) => (
                  <Box key={index} sx={{ mb: 2, p: 2, border: '1px solid #ddd', borderRadius: 1 }}>
                    <Grid container spacing={2} alignItems="center">
                      <Grid item xs={12} md={4}>
                        <FormControl fullWidth>
                          <InputLabel>Oil Batch</InputLabel>
                          <Select
                            value={oilBatch.oilBatchId}
                            onChange={(e) => handleOilBatchChange(index, 'oilBatchId', e.target.value)}
                            label="Oil Batch"
                          >
                            {oilBatches.map((batch) => (
                              <MenuItem key={batch.id} value={batch.id}>
                                {batch.oilBatchCode} ({batch.type}) — {batch.potencyPercent}%
                              </MenuItem>
                            ))}
                          </Select>
                        </FormControl>
                      </Grid>
                      
                      <Grid item xs={12} md={2}>
                        <Button
                          variant="outlined"
                          color="error"
                          onClick={() => handleOilBatchRemove(index)}
                        >
                          Remove
                        </Button>
                      </Grid>
                    </Grid>
                  </Box>
                ))}
                <Button variant="outlined" onClick={handleOilBatchAdd}>
                  Add Oil Batch
                </Button>
              </Grid>

              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Batch Code"
                  value={batchCode}
                  onChange={(e) => setBatchCode(e.target.value)}
                  helperText="Auto-generated batch code"
                />
              </Grid>

              <Grid item xs={12}>
                <Button
                  variant="contained"
                  color="primary"
                  onClick={handleCreateBatch}
                  disabled={!selectedProduct || !quantity || selectedOilBatches.length === 0}
                >
                  Create Batch
                </Button>
              </Grid>
            </Grid>
          </CardContent>
        </Card>
      )}

      {activeTab === 1 && (
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>
              Pending Retail Requests
            </Typography>
            
            {pendingRequests.length === 0 ? (
              <Alert severity="info">No pending requests</Alert>
            ) : (
              <List>
                {pendingRequests.map((request) => (
                  <React.Fragment key={request.id}>
                    <ListItem>
                      <ListItemText
                        primary={`${request.productId} - ${request.quantity} units`}
                        secondary={`Requested by: ${request.requestedBy} | Date: ${new Date(request.createdAt?.toDate()).toLocaleDateString()}`}
                      />
                      <Button
                        variant="contained"
                        color="success"
                        onClick={() => handleMarkFulfilled(request.id)}
                      >
                        Mark Fulfilled
                      </Button>
                    </ListItem>
                    <Divider />
                  </React.Fragment>
                ))}
              </List>
            )}
          </CardContent>
        </Card>
      )}

       {activeTab === 2 && (
  <Card>
    <CardContent>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2} gap={1}>
        <Typography variant="h6">Production Log</Typography>
        <Box display="flex" gap={1} flexWrap="wrap">
          {/* <Button
            onClick={() => loadFilteredLogs()}
            variant="contained"
          >
            Apply
          </Button> */}
          <Button
  onClick={() => {
    setFilterAcronym('');
    setFilterUser('');
    setStartDate(todayStr);
    setEndDate(todayStr);
    loadFilteredLogs({ startDate: todayStr, endDate: todayStr, productAcronym: undefined, userEmail: undefined });
  }}
  variant="text"
>
  Reset (Today)
</Button>
<Button
  onClick={() => {
    setFilterAcronym('');
    setFilterUser('');
    setStartDate('');
    setEndDate('');
    loadFilteredLogs({ startDate: undefined, endDate: undefined, productAcronym: undefined, userEmail: undefined });
  }}
  variant="text"
>
  Reset (All)
</Button>

          <Button
            onClick={async () => {
              try {
                const logs = await getRecentProductionLogs(25);
                setTodayLogs(logs);
              } catch (e) { console.error('Recent logs read failed', e); }
            }}
            variant="text"
          >
            Show last 25
          </Button>
          <Chip label={`Queued remaining: ${labelQueue.reduce((a, b) => a + (b.qtyRemaining || 0), 0)}`} />
            <Chip label={`Items: ${labelQueue.length}`} />

<Button
  variant="outlined"
  onClick={() => setPrintOpen(true)}
  disabled={labelQueue.length === 0}
>
  Print labels
</Button>
<Button
  variant="text"
  disabled={labelQueue.length === 0}
  onClick={async () => {
    try {
      await markQueuePrinted(currentUser.uid);
      await loadMyQueue(); // refresh
    } catch (e) {
      console.error('Clear (archive) failed', e);
    }
  }}
>
  Clear queue (archive)
</Button>

        </Box>
      </Box>

      {/* Filter bar */}
      <Box display="grid" gridTemplateColumns="repeat(12, 1fr)" gap={2} mb={2}>
        <TextField
          label="Start Date"
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          InputLabelProps={{ shrink: true }}
          sx={{ gridColumn: 'span 3' }}
        />
        <TextField
          label="End Date"
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          InputLabelProps={{ shrink: true }}
          sx={{ gridColumn: 'span 3' }}
        />
        <FormControl sx={{ gridColumn: 'span 3' }}>
  <InputLabel>Product</InputLabel>
  <Select
    label="Product"
    value={filterAcronym}
    onChange={(e) => setFilterAcronym(e.target.value)}
  >
    <MenuItem value="">All</MenuItem>
    {products.map((p) => (
      <MenuItem key={p.id} value={p.acronym}>
        {p.name} ({p.acronym})
      </MenuItem>
    ))}
  </Select>
</FormControl>


        {/* <TextField
          label="Batch Code starts with…"
          value={filterBatchPrefix}
          onChange={(e) => setFilterBatchPrefix(e.target.value)}
          sx={{ gridColumn: 'span 3' }}
        /> */}
        <TextField
          label="User email (exact)"
          value={filterUser}
          onChange={(e) => setFilterUser(e.target.value)}
          sx={{ gridColumn: 'span 6' }}
        />
      </Box>

      {/* Grouped list */}
      {groupedLogsByDate.dates.length === 0 ? (
        <Alert severity="info">No logs for the selected filters</Alert>
      ) : (
        groupedLogsByDate.dates.map((d) => (
          <Box key={d} sx={{ mb: 2 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              {d}
            </Typography>
            <Card variant="outlined">
              <List>
                {groupedLogsByDate.acc[d].map((log) => (
  <React.Fragment key={log.id}>
    <ListItem
      secondaryAction={
        <Button
          size="small"
          variant="outlined"
          onClick={() => setAskQtyFor(log)}
        >
          Add to queue
        </Button>
      }
    >
      <ListItemText
        primary={`${log.productAcronym} — ${log.quantityProduced} units @ ${log.dosageMg}mg`}
        secondary={
          <Box>
            <Typography variant="body2">
              Batch: {log.batchCode} • Oil: {log.oilBatchCode || '—'} ({log.oilType || '—'})
            </Typography>
            <Typography variant="caption" color="text.secondary">
              User: {log.userEmail || log.userId || '—'}
            </Typography>
          </Box>
        }
      />
    </ListItem>
    <Divider />
  </React.Fragment>
))}

              </List>
            </Card>
          </Box>
        ))
      )}
    </CardContent>
    <Dialog open={!!askQtyFor} onClose={() => { setAskQtyFor(null); setLabelQty(''); }}>
  <DialogTitle>Add to queue</DialogTitle>
  <DialogContent>
    <TextField
      autoFocus
      margin="dense"
      label="Quantity to encode"
      type="number"
      fullWidth
      value={labelQty}
      onChange={(e) => setLabelQty(e.target.value)}
      inputProps={{ min: 1 }}
      helperText={
        askQtyFor
          ? `${askQtyFor.batchCode} — ${askQtyFor.productAcronym} @ ${askQtyFor.dosageMg}mg`
          : ''
      }
    />
  </DialogContent>
  <DialogActions>
    <Button
      onClick={() => {
        setAskQtyFor(null);
        setLabelQty('');
      }}
      disabled={labelSaving}
    >
      Cancel
    </Button>
    <Button
      variant="contained"
      disabled={labelSaving}
      onClick={async () => {
        try {
          setLabelSaving(true);

          // --- validation + debug logs ---
          const qty = parseInt(labelQty, 10);
          if (!currentUser?.uid) {
            console.warn('[LabelQueue] No currentUser.uid, aborting');
            return;
          }
          if (!askQtyFor) {
            console.warn('[LabelQueue] No askQtyFor row, aborting');
            return;
          }
          if (!qty || qty <= 0) {
            console.warn('[LabelQueue] Invalid qty:', labelQty);
            return;
          }

          console.log('[LabelQueue] Saving', {
            userId: currentUser.uid,
            qty,
            batchCode: askQtyFor.batchCode,
            productAcronym: askQtyFor.productAcronym,
          });

          await upsertQueueItem({
            userId: currentUser.uid,
            userEmail: currentUser.email || '',
            batchId: askQtyFor.batchId || '',
            batchCode: askQtyFor.batchCode || '',
            productAcronym: askQtyFor.productAcronym || '',
            dosageMg: askQtyFor.dosageMg ?? 0,
            oilType: askQtyFor.oilType || '',
            // your logs use `date` (YYYY-MM-DD); this is fine either way:
            dateStr: askQtyFor.date || '',
            qty,
          });

          await loadMyQueue();
          setAskQtyFor(null);
          setLabelQty('');
        } catch (err) {
          console.error('[LabelQueue] Save failed:', err);
          alert('Failed to add to queue. See console for details.');
        } finally {
          setLabelSaving(false);
        }
      }}
    >
      {labelSaving ? 'Saving…' : 'Save'}
    </Button>
  </DialogActions>
</Dialog>
<Dialog open={printOpen} onClose={() => setPrintOpen(false)} fullScreen>
  <AppBar position="relative">
    <Toolbar>
      <Typography sx={{ flexGrow: 1 }}>Print Labels</Typography>

      <FormControl size="small" sx={{ mr: 2 }}>
        <InputLabel>Per sheet</InputLabel>
        <Select
          label="Per sheet"
          value={perSheet}
          onChange={(e) => setPerSheet(Number(e.target.value))}
          style={{ minWidth: 140 }}
        >
          <MenuItem value={6}>6 per sheet</MenuItem>
          <MenuItem value={12}>12 per sheet</MenuItem>
        </Select>
      </FormControl>

      <Button color="inherit" variant="outlined" onClick={() => window.print()}>
        Print
      </Button>
      <Button
        color="inherit"
        onClick={async () => {
          try {
            await markQueuePrinted(currentUser.uid);
            await loadMyQueue();
            setPrintOpen(false);
          } catch (e) {
            console.error('Mark printed failed', e);
          }
        }}
        sx={{ ml: 1 }}
      >
        Mark Printed & Close
      </Button>
    </Toolbar>
  </AppBar>

  <DialogContent sx={{ p: 0 }}>
    {labelQueue.length === 0 ? (
      <Box p={3}><Alert severity="info">No labels queued.</Alert></Box>
    ) : (
      <LabelSheet items={labelQueue} perSheet={perSheet} />
    )}
  </DialogContent>
</Dialog>

  </Card>
)}
    </Box>
  );
}

export default BakeryDashboard;
