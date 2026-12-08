const xlsx = require('xlsx');
const fs = require('fs');

// lync 

function handleUpload(req, res, io, pub) {
  const filePath = req.file?.path;
  const { table, user, SocketId } = req.body;


  try {
    if (table == 'PARATB_ENGINE_CALCMAP001') {
      const workbook = xlsx.readFile(filePath);
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      let rows = xlsx.utils.sheet_to_json(sheet, { header: 1 });
      const data = xlsx.utils.sheet_to_json(sheet, { defval: '' });

      // rows = rows.filter(row => row.some(cell => cell !== null && cell !== undefined && cell !== ''));
      // // ❌ Validate 1: Quá 50 dòng dữ liệu
      // console.log(data.length);
      // if (data.length > 50) {
      //   fs.unlinkSync(filePath);
      //   io.to(SocketId).emit('errorUploadFile', { Error: -1, Message: 'File quá 50 dòng, vui lòng kiểm tra lại' });
      //   return res.status(400).json({ error: 'File vượt quá 50 dòng. Đã xóa file.' });
      // }

      // // ❌ Validate 2: "TinhTrangXuLy" không được trùng nhau quá 10 lần
      // const countMap = {};
      // for (const row of data) {
      //   const key = row['DESTINATION_VIEW']?.toString().trim() || '';
      //   countMap[key] = (countMap[key] || 0) + 1;
      //   if (countMap[key] > 100000) {
      //     fs.unlinkSync(filePath);
      //     io.to(SocketId).emit('errorUploadFile', { Error: -1, Message: `Giá trị "${key}" trong cột "DESTINATION_VIEW" xuất hiện quá 10 lần, vui lòng kiểm tra lạ` });

      //     return res.status(400).json({ message: `Giá trị "${key}" trong cột "DESTINATION_VIEW" xuất hiện quá 10 lần. File đã bị xóa.` });
      //   }
      // }

      //if (rows.length <= 50 && rows.length > 0) {
      fnUploadFile(user, filePath, table, SocketId, pub);
      return res.json({
        message: 'Upload thành công',
        SocketId
      });

      // }
    } else {
      fnUploadFile(user, filePath, table, SocketId, pub);
      return res.json({
        message: 'Upload thành công',
        SocketId
      });
    }



  } catch (err) {
    console.log(err);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.status(500).json({ error: 'Lỗi xử lý file', details: err.message });
  }
}


function fnUploadFile(pUser, pFileName, tableName, pSocketId, pub) {
  l_JsonUser =
  {
    "User": pUser,
    "SocketChannel": "Data",
    "MyAction": "UPLOAD",
    "SpecialMission": "UploadExcel",
    "SpecialMessage":
    {
      "GetData": "N",
      "FileName": pFileName,
      "TableName": tableName,
      "Error": {}
    },
    "SocketId": pSocketId,
	"TableName": tableName
  };

  l_JsonFinal =
  {
    "UserHeader": l_JsonUser,
    "Data":
    {
      "UserData": l_JsonUser,
      "ActionArray":
        [
          {}
        ]
    }
  };
  // console.log('-------------------------------------');
  // console.log(l_JsonFinal);
  //  console.log('-------------------------------------');
  pub.publish("SubToDB", JSON.stringify(l_JsonFinal));
}

module.exports = { handleUpload };
