<template>
  <div>
    <AppRouteHeader>
      <AppButton variant="secondary" block @click="goBack('/products')">بازگشت</AppButton>
      <AppButton variant="primary" block @click="openProductModal()">افزودن محصول</AppButton>
      <AppButton variant="info" block :disabled="!catalogStore.products.length" @click="showBulkEdit = true">ویرایش گروهی محصولات</AppButton>
      <AppButton variant="primary" block @click="openCategoryModal()">افزودن دسته‌بندی</AppButton>
      <AppButton variant="secondary" block :disabled="!selectedCategoryObject" @click="openCategoryModal(selectedCategoryObject)">ویرایش دسته‌بندی</AppButton>
      <AppButton variant="secondary" block :disabled="!selectedCategoryObject" @click="openCategoryModal({ parent_id: selectedCategoryObject?.id || null })">افزودن زیرشاخه</AppButton>
      <AppButton variant="danger" block :disabled="!selectedCategoryObject" @click="showDeleteCategoryModal = true">حذف دسته</AppButton>
    </AppRouteHeader>

    <div class="grid items-start gap-4 xl:grid-cols-[230px_minmax(0,1fr)]">
      <ProductCatalogSidebar :category-tree="categoryTree" :selected-category-id="selectedCategoryId"
        @select="selectedCategoryId = $event" />

      <section ref="tableSectionRef" class="space-y-6">
        <ProductCatalogList :category-name="selectedCategoryObject?.name" :search-query="productSearch"
          :products="paginatedItems" :loading="catalogStore.loading" editable :total-rows="totalRows"
          :row-start-index="rowStartIndex" :page-size="pageSize" :page-size-options="pageSizeOptions"
          :current-page="currentPage" :total-pages="totalPages" :visible-page-numbers="visiblePageNumbers"
          @update:search-query="productSearch = $event"
          @update:page-size="pageSize = $event"
          @go-to-page="goToPage" @edit="openProductModal" @delete="openDeleteProduct" />
      </section>
    </div>

    <ProductCategoryModal :is-open="showCategoryModal" :category="selectedCategoryForModal"
      :categories="flatCategoryOptions" :saving="savingCategory" @close="closeCategoryModal"
      @save="handleSaveCategory" />

    <ProductFormModal :is-open="showProductModal" :product="selectedProduct" :categories="flatCategoryOptions"
      :saving="savingProduct" @close="closeProductModal" @save="handleSaveProduct" />

    <ProductBulkEditModal :is-open="showBulkEdit" :products="catalogStore.products"
      :categories="flatCategoryOptions" :saving="savingBulkEdit" :save-items="saveBulkItems"
      @close="showBulkEdit = false" @saved="finishBulkEdit" />

    <ConfirmModal :is-open="showDeleteCategoryModal" title="حذف دسته‌بندی"
      :message="selectedCategoryObject ? `آیا دسته‌بندی «${selectedCategoryObject.name}» حذف شود؟` : 'آیا این دسته‌بندی حذف شود؟'"
      :loading="deleting" @confirm="handleDeleteCategory(selectedCategoryObject)"
      @cancel="showDeleteCategoryModal = false" />

    <ConfirmModal :is-open="showDeleteProductModal" title="حذف محصول" :message="deleteProductMessage"
      :loading="deleting" @confirm="handleDeleteProduct" @cancel="showDeleteProductModal = false" />

    <UndoBar :visible="undoState.visible" :title="undoState.title" :message="undoState.message" @undo="handleUndo"
      @close="clearUndo" />
  </div>
</template>

<script setup>
import AppRouteHeader from '../ui/AppRouteHeader.vue';
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useReturnNavigation } from '../../composables/useReturnNavigation';
import { useToast } from 'vue-toastification';
import ConfirmModal from '../ConfirmModal.vue';
import AppButton from '../ui/AppButton.vue';
import ProductCategoryModal from './ProductCategoryModal.vue';
import ProductFormModal from './ProductFormModal.vue';
import ProductBulkEditModal from './ProductBulkEditModal.vue';
import UndoBar from '../UndoBar.vue';
import ProductCatalogList from './ProductCatalogList.vue';
import ProductCatalogSidebar from './ProductCatalogSidebar.vue';
import { useProductCatalogStore } from '../../stores/productCatalogStore';
import { usePaginatedList } from '../../composables/usePaginatedList';
import { restoreTableViewState, persistTableViewState } from '../../composables/useTableViewState';
import { useUndoAction } from '../../composables/useUndoAction';
import { useProductCatalogActions } from '../../composables/useProductCatalogActions';
import { normalizeTextDigits } from '../../utils/numberSearch';

const toast = useToast();
const router = useRouter();
const goBack = useReturnNavigation();
const catalogStore = useProductCatalogStore();

const productSearch = ref('');
const selectedCategoryId = ref(null);
const tableViewFields = { productSearch, selectedCategoryId };
restoreTableViewState('product-management', tableViewFields);
const tableSectionRef = ref(null);
const showBulkEdit = ref(false);
const savingBulkEdit = ref(false);

onMounted(async () => {
  await loadData();
});

const categoryTree = computed(() => catalogStore.categoryTree || []);
const selectedCategoryObject = computed(() => catalogStore.categories.find((item) => String(item.id) === String(selectedCategoryId.value)) || null);
const flatCategoryOptions = computed(() => {
  const result = [];
  const walk = (nodes, depth = 0) => {
    nodes.forEach((node) => {
      result.push({
        id: node.id,
        name: node.name,
        parent_id: node.parent_id,
        label: `${'— '.repeat(depth)}${node.name}`
      });
      if (node.children?.length) walk(node.children, depth + 1);
    });
  };
  walk(categoryTree.value);
  return result;
});

const visibleProducts = computed(() => {
  const query = normalizeTextDigits(productSearch.value).trim().toLowerCase();
  return catalogStore.products.filter((product) => {
    const matchesSearch = !query
      || normalizeTextDigits(product.name).toLowerCase().includes(query)
      || normalizeTextDigits(product.tag).toLowerCase().includes(query)
      || normalizeTextDigits(product.category_name).toLowerCase().includes(query);

    const matchesCategory = !selectedCategoryId.value || String(product.category_id) === String(selectedCategoryId.value)
      || isCategoryDescendant(product.category_id, selectedCategoryId.value);

    return matchesSearch && matchesCategory;
  });
});
const {
  currentPage,
  pageSize,
  pageSizeOptions,
  totalRows,
  totalPages,
  rowStartIndex,
  paginatedItems,
  visiblePageNumbers,
  goToPage
} = usePaginatedList(visibleProducts, {
  initialPageSize: 15,
  pageSizeOptions: [10, 15, 20, 50, 100],
  resetSources: [productSearch, selectedCategoryId],
  scrollTarget: tableSectionRef
});
restoreTableViewState('product-management-page', { currentPage, pageSize });
persistTableViewState('product-management', tableViewFields);
persistTableViewState('product-management-page', { currentPage, pageSize });

const { undoState, clearUndo, showUndo, handleUndo } = useUndoAction({
  onError: (error) => toast.error(error.message || 'بازگردانی با خطا مواجه شد')
});

const {
  showCategoryModal, showProductModal, showDeleteCategoryModal, showDeleteProductModal,
  savingCategory, savingProduct, deleting, selectedCategoryForModal, selectedProduct,
  deleteProductMessage, openCategoryModal, closeCategoryModal, openProductModal,
  closeProductModal, openDeleteProduct, handleSaveCategory, handleSaveProduct,
  handleDeleteCategory, handleDeleteProduct
} = useProductCatalogActions({ catalogStore, toast, reloadData: loadData, selectedCategoryId, showUndo });

async function loadData() {
  try {
    await catalogStore.fetchCatalog();
  } catch (_error) {
    toast.error(catalogStore.error || 'خطا در دریافت اطلاعات مدیریت محصول');
  }
}

function isCategoryDescendant(categoryId, selectedId) {
  const categories = catalogStore.categories;
  let current = categories.find((item) => String(item.id) === String(categoryId));
  while (current?.parent_id) {
    if (String(current.parent_id) === String(selectedId)) return true;
    current = categories.find((item) => String(item.id) === String(current.parent_id));
  }
  return false;
}

async function saveBulkItems(items) {
  savingBulkEdit.value = true;
  try {
    const result = await catalogStore.updateProducts(items);
    if (result.success) {
      const updated = new Map((result.data?.products || []).map((product) => [Number(product.id), product]));
      catalogStore.products = catalogStore.products.map((product) => updated.get(Number(product.id)) || product);
    }
    return result;
  } finally {
    savingBulkEdit.value = false;
  }
}

async function finishBulkEdit(count) {
  showBulkEdit.value = false;
  await loadData();
  toast.success(`${count.toLocaleString('fa-IR')} محصول ویرایش شد`);
}

</script>
