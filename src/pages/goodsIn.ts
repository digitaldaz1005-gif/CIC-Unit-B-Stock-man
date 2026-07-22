import { Layout } from "../layout/layout"
import { state } from "../services/state"
import {
  upsertStockItem,
  deleteStockItem,
  addMovement,
  type StockItem,
} from "../supabase"
import { showToast } from "../components/toast"
import { refreshData } from "../services/refresh"

export function renderGoodsIn(): HTMLElement {
  const content = document.createElement("div")

  // Build core options from stock (same dropdown pattern as Shipping)
  const coreOptions = state.stock
    .map(s => `<option value="${s.core}">${s.core} (${s.quantity} in stock)</option>`)
    .join("")

  content.innerHTML = `
    <div class="form-section">

      <form class="form" id="goodsInForm">
        <div class="form-header">Receive Stock</div>

        <div class="form-group">
          <label>Core Number</label>
          <select id="core" required>
            <option value="">Select a core...</option>
            ${coreOptions}
          </select>
        </div>

        <div class="form-group">
          <label>Quantity</label>
          <input id="quantity" type="number" min="1" placeholder="0" required>
        </div>

        <button type="submit">Receive Stock</button>
      </form>

      <div class="goods-in-side">

        <!-- Add New Core -->
        <div class="form" style="padding:0;overflow:hidden;">
          <div style="padding:16px 24px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:12px;">
            <div style="font-size:16px;font-weight:700;color:var(--text);">Add New Core</div>
            <button type="button" id="addCoreBtn" style="width:auto;padding:8px 16px;background:linear-gradient(135deg, var(--success), #059669);color:#fff;border:none;border-radius:var(--radius-sm);font-size:13px;font-weight:600;cursor:pointer;">+ Add New Core</button>
          </div>
          <div id="addCoreForm" style="display:none;padding:20px 24px;">
            <div class="form-group">
              <label>Core Number *</label>
              <input id="newCore" type="text" placeholder="e.g. TR12345" />
            </div>
            <div class="form-group">
              <label>Description (optional)</label>
              <input id="newDescription" type="text" placeholder="Core description" />
            </div>
            <div class="form-group">
              <label>Location (optional)</label>
              <input id="newLocation" type="text" placeholder="Storage location" />
            </div>
            <div class="form-group">
              <label>Starting Stock Quantity</label>
              <input id="newQuantity" type="number" min="0" value="0" />
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" id="saveCoreBtn" style="flex:1;">Save Core</button>
              <button type="button" id="cancelAddCoreBtn" class="secondary" style="flex:0 0 auto;width:auto;padding:12px 16px;background:var(--bg);border:1px solid var(--border-light);color:var(--text);border-radius:var(--radius-sm);font-size:14px;font-weight:600;cursor:pointer;">Cancel</button>
            </div>
          </div>
        </div>

        <!-- Delete Core -->
        <form class="form" id="deleteCoreForm" style="padding:0;overflow:hidden;">
          <div style="padding:16px 24px;border-bottom:1px solid var(--border);">
            <div style="font-size:16px;font-weight:700;color:var(--text);">Delete Core</div>
          </div>
          <div style="padding:16px 24px;display:flex;flex-direction:column;gap:12px;">
            <div class="form-group" style="margin-bottom:0;">
              <label>Core</label>
              <select id="deleteCoreSelect">
                <option value="">Select a core...</option>
                ${coreOptions}
              </select>
            </div>
            <button type="submit" style="background:linear-gradient(135deg, var(--danger), var(--red-dark));color:#fff;border:none;padding:10px 16px;border-radius:var(--radius-sm);font-size:13px;font-weight:600;cursor:pointer;width:100%;">Delete Core Permanently</button>
          </div>
        </form>

      </div>

      <div class="table-container">
        <table class="table">
          <thead>
            <tr>
              <th>Core</th>
              <th>Qty</th>
            </tr>
          </thead>
          <tbody>
            ${state.stock.length === 0
              ? `<tr><td colspan="2" style="text-align:center;padding:40px;color:var(--text-muted);">No stock items yet.</td></tr>`
              : state.stock.map(item => `
                <tr>
                  <td><strong>${item.core}</strong></td>
                  <td>${item.quantity}</td>
                </tr>
              `).join("")
            }
          </tbody>
        </table>
      </div>

    </div>
  `

  // ===== Receive Stock form =====
  const form = content.querySelector("#goodsInForm") as HTMLFormElement

  form.onsubmit = async (e) => {
    e.preventDefault()

    const core = (content.querySelector("#core") as HTMLSelectElement).value.trim()
    const quantity = Number((content.querySelector("#quantity") as HTMLInputElement).value)

    if (!core || quantity < 1) {
      showToast("Please fill in all fields.", "error")
      return
    }

    const submitBtn = form.querySelector("button")!
    submitBtn.disabled = true
    submitBtn.textContent = "Processing..."

    try {
      const existing = state.stock.find(s => s.core === core)

      if (existing) {
        existing.quantity += quantity
        existing.last_updated = new Date().toLocaleString()
        existing.low_stock_trigger ??= 0
        await upsertStockItem(existing)
      } else {
        const item = {
          core,
          quantity,
          low_stock_trigger: 0,
          last_updated: new Date().toLocaleString(),
        }
        state.stock.push(item)
        await upsertStockItem(item)
      }

      await addMovement({
        type: "IN",
        core,
        quantity,
        date: new Date().toLocaleString(),
      })

      showToast(`Received ${quantity} × ${core} successfully.`, "success")
      form.reset()
      await refreshData()
    } catch (err: any) {
      showToast(err?.message ?? "Failed to receive stock.", "error")
    } finally {
      submitBtn.disabled = false
      submitBtn.textContent = "Receive Stock"
    }
  }

  // ===== Add New Core =====
  const addCoreBtn = content.querySelector("#addCoreBtn") as HTMLButtonElement
  const addCoreForm = content.querySelector("#addCoreForm") as HTMLElement
  const newCoreInput = content.querySelector("#newCore") as HTMLInputElement
  const newDescInput = content.querySelector("#newDescription") as HTMLInputElement
  const newLocInput = content.querySelector("#newLocation") as HTMLInputElement
  const newQtyInput = content.querySelector("#newQuantity") as HTMLInputElement
  const saveCoreBtn = content.querySelector("#saveCoreBtn") as HTMLButtonElement
  const cancelAddCoreBtn = content.querySelector("#cancelAddCoreBtn") as HTMLButtonElement

  addCoreBtn.onclick = () => {
    const isVisible = addCoreForm.style.display !== "none"
    addCoreForm.style.display = isVisible ? "none" : "block"
    if (!isVisible) {
      newCoreInput.focus()
    }
  }

  cancelAddCoreBtn.onclick = () => {
    addCoreForm.style.display = "none"
    newCoreInput.value = ""
    newDescInput.value = ""
    newLocInput.value = ""
    newQtyInput.value = "0"
  }

  saveCoreBtn.onclick = async () => {
    const core = newCoreInput.value.trim()
    const description = newDescInput.value.trim()
    const location = newLocInput.value.trim()
    const quantity = Number(newQtyInput.value) || 0

    // Validate core number is not blank
    if (!core) {
      showToast("Core Number is required.", "error")
      newCoreInput.focus()
      return
    }

    // Prevent duplicate core numbers
    const duplicate = state.stock.find(s => s.core.toLowerCase() === core.toLowerCase())
    if (duplicate) {
      showToast(`Core "${core}" already exists.`, "error")
      return
    }

    saveCoreBtn.disabled = true
    saveCoreBtn.textContent = "Saving..."

    try {
      const newItem: StockItem = {
        core,
        description: description || undefined,
        location: location || undefined,
        quantity,
        low_stock_trigger: 0,
        last_updated: new Date().toLocaleString(),
      }

      state.stock.push(newItem)
      await upsertStockItem(newItem)

      showToast(`Core "${core}" added successfully.`, "success")

      // Reset form and collapse
      addCoreForm.style.display = "none"
      newCoreInput.value = ""
      newDescInput.value = ""
      newLocInput.value = ""
      newQtyInput.value = "0"

      // Refresh UI — dropdowns across the app will pick up the new core
      await refreshData()
    } catch (err: any) {
      showToast(err?.message ?? "Failed to add core.", "error")
    } finally {
      saveCoreBtn.disabled = false
      saveCoreBtn.textContent = "Save Core"
    }
  }

  // ===== Delete Core =====
  const deleteForm = content.querySelector("#deleteCoreForm") as HTMLFormElement
  const deleteSelect = content.querySelector("#deleteCoreSelect") as HTMLSelectElement

  deleteForm.onsubmit = async (e) => {
    e.preventDefault()

    const core = deleteSelect.value.trim()
    if (!core) {
      showToast("Please select a core to delete.", "error")
      return
    }

    const stock = state.stock.find(s => s.core === core)
    if (!stock) {
      showToast(`Core "${core}" not found.`, "error")
      return
    }

    const confirmed = confirm(
      `Are you sure you want to permanently delete this core?\n\n` +
      `Core: ${stock.core}\n` +
      `Description: ${stock.description || "—"}\n` +
      `Current Stock: ${stock.quantity}`
    )
    if (!confirmed) return

    const submitBtn = deleteForm.querySelector("button")!
    submitBtn.disabled = true
    submitBtn.textContent = "Deleting..."

    try {
      await deleteStockItem(core)

      // Remove from in-memory state immediately
      state.stock = state.stock.filter(s => s.core !== core)

      showToast(`Core "${core}" deleted permanently.`, "success")

      // Refresh UI — dropdowns across the app will no longer show this core
      await refreshData()
    } catch (err: any) {
      showToast(err?.message ?? "Failed to delete core.", "error")
    } finally {
      submitBtn.disabled = false
      submitBtn.textContent = "Delete Core Permanently"
    }
  }

  return Layout("Goods In", content)
}