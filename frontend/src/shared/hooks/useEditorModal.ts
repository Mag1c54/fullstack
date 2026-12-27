import { Form } from 'antd'
import type { FormInstance } from 'antd'
import { useState } from 'react'

type EntityWithId = { id: number | string }
type FormValues<TForm extends object> = Parameters<FormInstance<TForm>['setFieldsValue']>[0]

export function useEditorModal<TForm extends object, TEntity extends EntityWithId = EntityWithId>() {
  const [form] = Form.useForm<TForm>()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<TEntity | null>(null)

  const openCreate = (defaults?: FormValues<TForm>) => {
    setEditing(null)
    form.resetFields()
    if (defaults) form.setFieldsValue(defaults)
    setOpen(true)
  }

  const openEdit = (entity: TEntity, values: FormValues<TForm>) => {
    setEditing(entity)
    form.resetFields()
    form.setFieldsValue(values)
    setOpen(true)
  }

  const close = () => {
    setOpen(false)
    setEditing(null)
  }

  const closeAfterSave = () => {
    form.resetFields()
    close()
  }

  return { form, open, editing, openCreate, openEdit, close, closeAfterSave }
}
