import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Grid,
  Card,
  CardContent,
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
  getProductionLogsFiltered
} from '../services/firebase';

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

  useEffect(() => {
    loadData();
    const unsub = onAuthChange((u) => setCurrentUser(u));
    return () => unsub();
  }, []);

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
                    <ListItem>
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
  </Card>
)}
    </Box>
  );
}

export default BakeryDashboard;
